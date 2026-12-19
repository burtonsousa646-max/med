import { PartnersGrpcClient } from '../src/partners/client.ts'
import { Controller, Get, Inject, Req } from '@nestjs/common'
import type { Request } from 'express'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { status } from '@grpc/grpc-js'
import { readGatewayConfig } from '@platform/config'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ClientIdentityResolver } from '../src/client-identity/index.ts'
import { RequestScope } from '../src/grpc/index.ts'
import { clearTestNamespace, establishTestGate, rateFixture } from './auth-rate-fixture.ts'
import { createGateway } from '../src/app.ts'
import { AuthGrpcClient } from '../src/auth/client.ts'
import { AUTH_ORIGINS } from '../src/auth/controller.ts'
import { VisitorCookies } from '../src/auth/cookies.ts'
import { EmailRateLimiter } from '../src/auth/limiter.ts'
import { AuthPolicy } from '../src/auth/policy.ts'
import { SuggestionGrpcClient } from '../src/clients/suggestion/index.ts'
import { FeatureFlagsService } from '../src/feature-flags.ts'
import { createAppRegistry } from '../src/openapi/index.ts'

const secret = randomBytes(32).toString('hex')
const { settings, limiter } = rateFixture(secret, 11)
const auth = {
  requestEmailCode: vi.fn().mockResolvedValue({}),
  verifyEmailCode: vi.fn().mockResolvedValue({
    tokens: { accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh' },
  }),
  refreshSession: vi.fn().mockResolvedValue({ accessToken: 'synthetic-new-access' }),
  revokeSession: vi.fn().mockResolvedValue({}),
  validateSession: vi.fn(),
}
const client = auth as unknown as AuthGrpcClient
const resolver = new ClientIdentityResolver([])
let gateway: Awaited<ReturnType<typeof createGateway>> | undefined
let base = ''
const headers = { 'content-type': 'application/json', origin: 'https://example.test' }

beforeAll(async () => {
  await limiter.connection.connect()
  const config = readGatewayConfig({
    UNLEASH_URL: 'http://127.0.0.1:1/api',
    UNLEASH_API_TOKEN: 'test',
    LOG_LEVEL: 'error',
  })
  gateway = await createGateway({
    config,
    apps: createAppRegistry(pathToFileURL(resolve('dist/openapi') + '/')),
    authPolicy: new AuthPolicy(client, ['https://example.test']),
    testFlags: {},
    validateResponses: true,
    beforeRequest: () => Promise.resolve(),
    providers: [
      { provide: SuggestionGrpcClient, useValue: {} },
      { provide: PartnersGrpcClient, useValue: {} },
      { provide: AuthGrpcClient, useValue: client },
      { provide: EmailRateLimiter, useValue: limiter },
      { provide: VisitorCookies, useValue: new VisitorCookies(secret) },
      { provide: ClientIdentityResolver, useValue: resolver },
      { provide: AUTH_ORIGINS, useValue: ['https://example.test'] },
    ],
  })
  await gateway.app.listen(0, '127.0.0.1')
  gateway.health.markReady()
  base = await gateway.app.getUrl()
})
beforeEach(async () => {
  await clearTestNamespace(limiter, settings)
  await establishTestGate(limiter, settings)
})
afterAll(async () => {
  if (gateway) await gateway.close()
  await clearTestNamespace(limiter, settings)
  limiter.connection.close()
})

describe('005: операции входа Gateway', () => {
  it('R1.3 отклоняет шестнадцатую отправку по одному посетителю до вызова Auth', async () => {
    let visitor = ''
    const startCount = auth.requestEmailCode.mock.calls.length
    for (let n = 0; n < 16; n++) {
      const response = await fetch(base + '/api/v1/auth/email', {
        method: 'POST',
        headers: { ...headers, ...(visitor ? { cookie: visitor } : {}) },
        body: JSON.stringify({ email: `person${n}@example.test` }),
      })
      expect(response.status).toBe(n === 15 ? 429 : 202)
      if (!visitor) {
        const raw = response.headers.get('set-cookie')!
        expect(raw).toContain('HttpOnly')
        expect(raw).toContain('Secure')
        expect(raw).toContain('SameSite=Lax')
        visitor = raw.split(';')[0]!
      }
    }
    expect(auth.requestEmailCode.mock.calls.length - startCount).toBe(15)
  })
  it('R1.3 атомарно допускает не более 15 параллельных запросов одного посетителя', async () => {
    const id = randomBytes(32).toString('base64url')
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () =>
        limiter.assertAllowed(id, '192.0.2.1', new RequestScope(3000)),
      ),
    )
    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(15)
    expect(results.filter((item) => item.status === 'rejected')).toHaveLength(5)
  })
  it('при отказе Redis закрывает отправку кода', async () => {
    const offline = new EmailRateLimiter({
      ...settings,
      url: 'redis://127.0.0.1:1',
      timeoutMs: 100,
    })
    try {
      await expect(
        offline.assertAllowed('synthetic-visitor', '192.0.2.2', new RequestScope(3000)),
      ).rejects.toMatchObject({ status: 503 })
    } finally {
      offline.connection.close()
    }
  })
  it('R1.3 121-й запрос с одного IP отклоняется даже при смене cookie и подмене X-Forwarded-For', async () => {
    const startCount = auth.requestEmailCode.mock.calls.length
    for (let n = 0; n < 121; n++) {
      const response = await fetch(base + '/api/v1/auth/email', {
        method: 'POST',
        headers: { ...headers, 'x-forwarded-for': `192.0.2.${(n % 200) + 1}` },
        body: JSON.stringify({ email: `visitor${n}@example.test` }),
      })
      expect(response.status).toBe(n === 120 ? 429 : 202)
      if (n === 120) expect(response.headers.getSetCookie()).toEqual([])
    }
    expect(auth.requestEmailCode.mock.calls.length - startCount).toBe(120)
  }, 30_000)
  it('при первом запуске Redis закрывает отправку и не выдаёт cookie', async () => {
    await clearTestNamespace(limiter, settings)
    const before = auth.requestEmailCode.mock.calls.length
    const response = await fetch(base + '/api/v1/auth/email', {
      method: 'POST',
      headers,
      body: JSON.stringify({ email: 'person@example.test' }),
    })
    expect(response.status).toBe(503)
    expect(response.headers.getSetCookie()).toEqual([])
    expect(auth.requestEmailCode.mock.calls.length).toBe(before)
  })
  it('не выдаёт новую cookie при несовпадении общей политики', async () => {
    await limiter.connection.current().set('auth-rate:gate', 'different-policy:0')
    const before = auth.requestEmailCode.mock.calls.length
    const response = await fetch(base + '/api/v1/auth/email', {
      method: 'POST',
      headers,
      body: JSON.stringify({ email: 'person@example.test' }),
    })
    expect(response.status).toBe(503)
    expect(response.headers.getSetCookie()).toEqual([])
    expect(auth.requestEmailCode.mock.calls.length).toBe(before)
  })
  it('при таймауте Redis не выдаёт cookie и не вызывает Auth', async () => {
    const before = auth.requestEmailCode.mock.calls.length
    const spy = vi.spyOn(limiter.connection, 'current').mockImplementationOnce(() => {
      throw new Error('Redis timeout')
    })
    try {
      const response = await fetch(base + '/api/v1/auth/email', {
        method: 'POST',
        headers,
        body: JSON.stringify({ email: 'person@example.test' }),
      })
      expect(response.status).toBe(503)
      expect(response.headers.getSetCookie()).toEqual([])
      expect(auth.requestEmailCode.mock.calls.length).toBe(before)
    } finally {
      spy.mockRestore()
    }
  })
  it('не отправляет код и не выдаёт cookie, когда доверенный IP недоступен', async () => {
    const before = auth.requestEmailCode.mock.calls.length
    const spy = vi
      .spyOn(resolver, 'resolve')
      .mockRejectedValueOnce(new Error('нет сетевого адреса'))
    try {
      const response = await fetch(base + '/api/v1/auth/email', {
        method: 'POST',
        headers,
        body: JSON.stringify({ email: 'person@example.test' }),
      })
      expect(response.status).toBeGreaterThanOrEqual(400)
      expect(response.headers.getSetCookie()).toEqual([])
      expect(auth.requestEmailCode.mock.calls.length).toBe(before)
    } finally {
      spy.mockRestore()
    }
  })
  it('R1.1 R2.1 подтверждает код и выставляет две защищённые cookie без токенов в теле', async () => {
    const response = await fetch(base + '/api/v1/auth/email', {
      method: 'POST',
      headers,
      body: JSON.stringify({ email: 'person@example.test', code: '123456' }),
    })
    expect(response.status).toBe(204)
    const values = response.headers.getSetCookie()
    expect(values).toHaveLength(2)
    expect(values[0]).toContain('access_token=')
    expect(values[0]).toContain('Path=/api/v1;')
    expect(values[1]).toContain('Path=/api/v1/auth/sessions;')
    expect(await response.text()).toBe('')
    expect(await limiter.connection.current().keys(`auth-rate:${settings.scope}:*`)).toEqual([])
  })
  it('R3.4 R3.6 обновляет и отзывает сессию по refresh cookie', async () => {
    const common = { ...headers, cookie: 'refresh_token=synthetic-refresh' }
    const refresh = await fetch(base + '/api/v1/auth/sessions/refresh', {
      method: 'POST',
      headers: common,
    })
    expect(refresh.status).toBe(204)
    expect(refresh.headers.getSetCookie()).toHaveLength(1)
    const logout = await fetch(base + '/api/v1/auth/sessions', {
      method: 'DELETE',
      headers: common,
    })
    expect(logout.status).toBe(204)
    expect(logout.headers.getSetCookie()).toHaveLength(2)
  })
  it('отклоняет неизвестный Origin и некорректный код до вызова Auth', async () => {
    const before = auth.verifyEmailCode.mock.calls.length
    const badOrigin = await fetch(base + '/api/v1/auth/email', {
      method: 'POST',
      headers: { ...headers, origin: 'https://wrong.test' },
      body: JSON.stringify({ email: 'person@example.test', code: '123456' }),
    })
    expect(badOrigin.status).toBe(403)
    const badCode = await fetch(base + '/api/v1/auth/email', {
      method: 'POST',
      headers,
      body: JSON.stringify({ email: 'person@example.test', code: 'bad' }),
    })
    expect(badCode.status).toBe(400)
    expect(auth.verifyEmailCode.mock.calls.length).toBe(before)
  })
  it('R3.5 вычисляет флаги с подтверждённым пользователем без продления активности', async () => {
    if (!gateway) throw new Error('Gateway не запущен')
    const evaluate = vi.spyOn(gateway.app.get(FeatureFlagsService), 'evaluateNames')
    try {
      auth.validateSession.mockResolvedValueOnce({
        userId: 'trusted-user',
        verifiedEmail: 'person@example.test',
      })
      const response = await fetch(base + '/api/v1/feature-flags/landing', {
        headers: { cookie: 'access_token=synthetic-access' },
      })
      expect(response.status).toBe(200)
      expect(auth.validateSession).toHaveBeenLastCalledWith(
        { accessToken: 'synthetic-access', userActivity: false },
        expect.anything(),
      )
      expect(evaluate).toHaveBeenCalledWith([], { userId: 'trusted-user' })
    } finally {
      evaluate.mockRestore()
    }
  })
  it('публичные флаги доступны без действительной сессии и закрыты при сбое Auth', async () => {
    auth.validateSession
      .mockRejectedValueOnce({ code: status.UNAUTHENTICATED })
      .mockRejectedValueOnce({ code: status.UNAVAILABLE })
    const send = () =>
      fetch(base + '/api/v1/feature-flags/landing', {
        headers: { cookie: 'access_token=synthetic-access' },
      })
    expect((await send()).status).toBe(200)
    expect((await send()).status).toBe(503)
  })
  it('возвращает 401 при отказе Auth и 503 при недоступности', async () => {
    auth.verifyEmailCode
      .mockRejectedValueOnce({ code: status.UNAUTHENTICATED })
      .mockRejectedValueOnce({ code: status.UNAVAILABLE })
    const send = () =>
      fetch(base + '/api/v1/auth/email', {
        method: 'POST',
        headers,
        body: JSON.stringify({ email: 'person@example.test', code: '123456' }),
      })
    expect((await send()).status).toBe(401)
    expect((await send()).status).toBe(503)
  })
})

/** Тестовый защищённый маршрут показывает, что сбой Auth не допускает обработчик. */
@Controller('/api')
class ProtectedController {
  static executions = 0
  constructor(@Inject(AuthPolicy) private readonly policy: AuthPolicy) {}
  @Get('/v1/protected-test')
  get(@Req() req: Request) {
    ProtectedController.executions++
    return { userId: this.policy.getIdentity(req)?.userId }
  }
}

describe('005: защита маршрута', () => {
  it('R3.1–R3.3 разрешает только подтверждённого автора и закрывает действие при сбое', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'auth-guard-'))
    const original = JSON.parse(await readFile(resolve('dist/openapi/platform.json'), 'utf8')) as {
      paths: Record<string, unknown>
      components: { securitySchemes: Record<string, unknown> }
    }
    original.components.securitySchemes['Access'] = {
      type: 'apiKey',
      in: 'cookie',
      name: 'access_token',
    }
    original.paths['/v1/protected-test'] = {
      get: {
        operationId: 'protectedTest',
        security: [{ Access: [] }],
        responses: {
          '200': {
            description: 'Успех',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { userId: { type: 'string' } },
                  required: ['userId'],
                  additionalProperties: false,
                },
              },
            },
          },
          '401': { description: 'Нет сессии' },
          '503': { description: 'Недоступно' },
        },
      },
    }
    await writeFile(join(folder, 'platform.json'), JSON.stringify(original))
    const [baseDefinition] = createAppRegistry(pathToFileURL(folder + '/'))
    if (!baseDefinition) throw new Error('Нет реестра')
    const config = readGatewayConfig({
      UNLEASH_URL: 'http://127.0.0.1:1/api',
      UNLEASH_API_TOKEN: 'test',
      LOG_LEVEL: 'error',
    })
    const policy = new AuthPolicy(client, ['https://example.test'])
    const protectedGateway = await createGateway({
      config,
      authPolicy: policy,
      testFlags: {},
      beforeRequest: () => Promise.resolve(),
      apps: [
        {
          ...baseDefinition,
          operations: [
            ...baseDefinition.operations,
            {
              method: 'GET',
              path: '/v1/protected-test',
              operationId: 'protectedTest',
              controller: ProtectedController,
              handler: 'get',
              access: 'session' as const,
              userActivity: true,
            },
          ],
        },
      ],
      providers: [
        { provide: SuggestionGrpcClient, useValue: {} },
        { provide: PartnersGrpcClient, useValue: {} },
        { provide: AuthGrpcClient, useValue: client },
        { provide: EmailRateLimiter, useValue: limiter },
        { provide: VisitorCookies, useValue: new VisitorCookies(secret) },
        { provide: ClientIdentityResolver, useValue: new ClientIdentityResolver([]) },
        { provide: AUTH_ORIGINS, useValue: ['https://example.test'] },
      ],
    })
    try {
      await protectedGateway.app.listen(0, '127.0.0.1')
      protectedGateway.health.markReady()
      const url = (await protectedGateway.app.getUrl()) + '/api/v1/protected-test'
      const send = () =>
        fetch(url, { headers: { cookie: 'access_token=synthetic-access', 'x-user-id': 'forged' } })
      ProtectedController.executions = 0
      auth.validateSession
        .mockRejectedValueOnce({ code: status.UNAVAILABLE })
        .mockRejectedValueOnce({ code: status.UNAUTHENTICATED, details: 'access_expired' })
        .mockResolvedValueOnce({ userId: 'trusted-user', verifiedEmail: 'person@example.test' })
      expect((await send()).status).toBe(503)
      const expired = await send()
      expect(expired.status).toBe(401)
      expect(await expired.json()).toMatchObject({ code: 'access_expired' })
      expect(ProtectedController.executions).toBe(0)
      const allowed = await send()
      expect(allowed.status).toBe(200)
      expect(await allowed.json()).toEqual({ userId: 'trusted-user' })
      expect(ProtectedController.executions).toBe(1)
      expect(auth.validateSession).toHaveBeenLastCalledWith(
        { accessToken: 'synthetic-access', userActivity: true },
        expect.anything(),
      )
    } finally {
      await protectedGateway.close()
      await rm(folder, { recursive: true, force: true })
    }
  })
})
