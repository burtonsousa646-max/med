import { Controller, Get } from '@nestjs/common'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { join, resolve } from 'node:path'
import { status } from '@grpc/grpc-js'
import { readGatewayConfig } from '@platform/config'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGateway } from '../src/app.ts'
import { STATS_SECTION } from '../src/auth/feature-flags.ts'
import { AuthGrpcClient } from '../src/auth/client.ts'
import { AUTH_ORIGINS } from '../src/auth/controller.ts'
import { VisitorCookies } from '../src/auth/cookies.ts'
import { EmailRateLimiter } from '../src/auth/limiter.ts'
import { AuthPolicy } from '../src/auth/policy.ts'
import { ClientIdentityResolver } from '../src/client-identity/index.ts'
import { SuggestionGrpcClient } from '../src/clients/suggestion/index.ts'
import { createAppRegistry } from '../src/openapi/index.ts'
import { PartnersGrpcClient } from '../src/partners/client.ts'

const userId = '018f4ca0-f068-7762-8a00-000000000002'
const invitationId = '018f4ca0-f068-7762-8a00-000000000003'
const identity = { userId, verifiedEmail: 'verified@example.test' }
const auth = { validateSession: vi.fn().mockResolvedValue(identity) }
const partners = {
  getUserAccess: vi.fn().mockResolvedValue({ roleCode: 'partner-employee', permissions: [] }),
  getUserProfile: vi.fn().mockResolvedValue({ profile: { userId, canInvite: false } }),
  createInvitation: vi.fn().mockResolvedValue({
    invitation: { invitationId, expiresAt: { seconds: '1800000000', nanos: 0 } },
  }),
  acceptInvitation: vi.fn().mockResolvedValue({}),
  revokeInvitation: vi.fn().mockResolvedValue({}),
}
let gateway: Awaited<ReturnType<typeof createGateway>> | undefined
let base: string
let folder: string
const sectionHandler = vi.fn(() => ({ ok: true }))

@Controller('/api')
class SectionFixtureController {
  @Get('/v1/test-section')
  readSection() {
    return sectionHandler()
  }
}
const headers = {
  'content-type': 'application/json',
  origin: 'https://example.test',
  cookie: 'access_token=token',
}
beforeAll(async () => {
  const config = readGatewayConfig({
    UNLEASH_URL: 'http://127.0.0.1:1/api',
    UNLEASH_API_TOKEN: 'test',
    LOG_LEVEL: 'error',
  })
  const [platform] = createAppRegistry(pathToFileURL(resolve('dist/openapi') + '/'))
  if (!platform) throw new Error('Контракт Gateway отсутствует')
  const document = JSON.parse(await readFile(platform.documentFile, 'utf8')) as {
    paths: Record<string, unknown>
  }
  document.paths['/v1/test-section'] = {
    get: {
      operationId: 'readSection',
      security: [{ Access: [] }],
      responses: {
        '200': {
          description: 'Операция выполнена',
          content: {
            'application/json': {
              schema: { type: 'object', properties: { ok: { type: 'boolean' } } },
            },
          },
        },
        '401': { $ref: '#/components/responses/Unauthorized' },
        '403': {
          description: 'Доступ запрещён',
          content: {
            'application/json': {
              schema: {
                oneOf: [
                  { $ref: '#/components/schemas/SectionAccessDenied' },
                  { $ref: '#/components/schemas/OperationAccessDenied' },
                ],
              },
            },
          },
        },
        '503': { $ref: '#/components/responses/Unavailable' },
      },
    },
  }
  folder = await mkdtemp(join(tmpdir(), 'med-section-test-'))
  const documentFile = join(folder, 'platform.json')
  await writeFile(documentFile, JSON.stringify(document))
  gateway = await createGateway({
    config,
    apps: [
      {
        ...platform,
        documentFile,
        operations: [
          ...platform.operations,
          {
            operationId: 'readSection',
            method: 'GET',
            path: '/v1/test-section',
            controller: SectionFixtureController,
            handler: 'readSection',
            userActivity: false,
            access: {
              section: 'stats',
              sectionPermission: 'stats.access',
              actionPermissions: ['stats.read'],
              flag: STATS_SECTION,
            },
          },
        ],
      },
    ],
    authPolicy: new AuthPolicy(auth as unknown as AuthGrpcClient, ['https://example.test']),
    testFlags: { [STATS_SECTION]: true },
    validateResponses: true,
    beforeRequest: () => Promise.resolve(),
    providers: [
      { provide: PartnersGrpcClient, useValue: partners },
      { provide: AuthGrpcClient, useValue: auth },
      { provide: SuggestionGrpcClient, useValue: {} },
      { provide: EmailRateLimiter, useValue: {} },
      { provide: VisitorCookies, useValue: {} },
      { provide: ClientIdentityResolver, useValue: {} },
      { provide: AUTH_ORIGINS, useValue: [] },
    ],
  })
  await gateway.app.listen(0, '127.0.0.1')
  gateway.health.markReady()
  base = await gateway.app.getUrl()
})
beforeEach(() => {
  vi.clearAllMocks()
})
afterAll(async () => {
  await gateway?.close()
  if (folder) await rm(folder, { recursive: true, force: true })
})
describe('010/T2: чтение прав кабинета', () => {
  const path = '/api/v1/partners/access'

  it('отклоняет анонимный запрос до вызова Partners', async () => {
    expect((await fetch(base + path)).status).toBe(401)
    expect(partners.getUserAccess).not.toHaveBeenCalled()
  })

  it('R4.1 и R5.4: читает права пользователя из сессии без кеша', async () => {
    partners.getUserAccess.mockResolvedValueOnce({
      roleCode: 'partner-employee',
      permissions: ['campaigns.section.access'],
    })
    const initial = await fetch(base + path, { headers })
    expect(initial.status).toBe(200)
    expect(initial.headers.get('cache-control')).toBe('no-store')
    expect(await initial.json()).toEqual({
      role: 'partner-employee',
      permissions: ['campaigns.section.access'],
    })
    const updated = await fetch(base + path, { headers })
    expect(updated.status).toBe(200)
    expect(await updated.json()).toEqual({ role: 'partner-employee', permissions: [] })
    expect(auth.validateSession).toHaveBeenCalledWith(
      { accessToken: 'token', userActivity: false },
      expect.anything(),
    )
    expect(partners.getUserAccess).toHaveBeenCalledTimes(2)
    expect(partners.getUserAccess).toHaveBeenCalledWith({ userId }, expect.anything())
  })

  it('возвращает временную ошибку, если Partners не подтвердил права', async () => {
    partners.getUserAccess.mockRejectedValueOnce(new Error('private'))
    const response = await fetch(base + path, { headers })
    expect(response.status).toBe(503)
    expect(await response.text()).not.toContain('private')
  })
})
describe('010/T3: допуск до обработчика Gateway', () => {
  const sectionPath = '/api/v1/test-section'
  it('не проверяет права без сессии и не вызывает обработчик', async () => {
    const response = await fetch(base + sectionPath)
    expect(response.status).toBe(401)
    expect(partners.getUserAccess).not.toHaveBeenCalled()
    expect(sectionHandler).not.toHaveBeenCalled()
  })

  it('различает запрет раздела и операции, проверяет отзыв на следующем запросе', async () => {
    partners.getUserAccess
      .mockResolvedValueOnce({
        roleCode: 'partner-employee',
        permissions: ['stats.access', 'stats.read'],
      })
      .mockResolvedValueOnce({ roleCode: 'partner-employee', permissions: ['stats.access'] })
      .mockResolvedValueOnce({ roleCode: 'partner-employee', permissions: ['stats.read'] })
    expect((await fetch(base + sectionPath, { headers })).status).toBe(200)
    const action = await fetch(base + sectionPath, { headers })
    expect(action.status).toBe(403)
    expect(await action.json()).toMatchObject({ code: 'operation_access_denied' })
    const section = await fetch(base + sectionPath, { headers })
    expect(section.status).toBe(403)
    expect(await section.json()).toMatchObject({
      code: 'section_access_denied',
      details: { section: 'stats' },
    })
    expect(sectionHandler).toHaveBeenCalledTimes(1)
    expect(partners.getUserAccess).toHaveBeenLastCalledWith({ userId }, expect.anything())
  })

  it('закрывает доступ до обработчика при недоступности Partners', async () => {
    partners.getUserAccess.mockRejectedValueOnce(new Error('private'))
    const response = await fetch(base + sectionPath, { headers })
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ code: 'service_unavailable' })
    expect(sectionHandler).not.toHaveBeenCalled()
  })
})
describe('006/T4: профиль и приглашения', () => {
  it('не продлевает сессию при чтении профиля и использует пользователя из Auth', async () => {
    const response = await fetch(base + '/api/v1/partners/profile', { headers })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ userId, canInvite: false })
    expect(auth.validateSession).toHaveBeenCalledWith(
      { accessToken: 'token', userActivity: false },
      expect.anything(),
    )
    expect(partners.getUserProfile).toHaveBeenCalledWith({ userId }, expect.anything())
  })
  it('передаёт идентичность и UUID в команды приглашения и учитывает активность', async () => {
    const path = base + '/api/v1/partners/invitations/' + invitationId
    const created = await fetch(path, {
      method: 'POST',
      headers,
      body: JSON.stringify({ recipientEmail: 'other@example.test' }),
    })
    expect(created.status).toBe(201)
    expect(await created.json()).toEqual({ invitationId, expiresAt: '2027-01-15T08:00:00.000Z' })
    expect(partners.createInvitation).toHaveBeenCalledWith(
      { actorUserId: userId, recipientEmail: 'other@example.test', idempotencyKey: invitationId },
      expect.anything(),
    )
    expect(
      (
        await fetch(path, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ status: 'accepted' }),
        })
      ).status,
    ).toBe(204)
    expect(partners.acceptInvitation).toHaveBeenCalledWith(
      { actorUserId: userId, verifiedEmail: identity.verifiedEmail, invitationId },
      expect.anything(),
    )
    expect((await fetch(path, { method: 'DELETE', headers })).status).toBe(204)
    expect(partners.revokeInvitation).toHaveBeenCalledWith(
      { actorUserId: userId, invitationId },
      expect.anything(),
    )
    expect(auth.validateSession).toHaveBeenCalledTimes(3)
    for (const [request] of auth.validateSession.mock.calls as [{ userActivity: boolean }][]) {
      expect(request.userActivity).toBe(true)
    }
  })
  it('скрывает чужое приглашение и не раскрывает детали ошибки', async () => {
    partners.acceptInvitation.mockRejectedValueOnce(
      Object.assign(new Error('private'), { code: status.NOT_FOUND }),
    )
    const response = await fetch(base + '/api/v1/partners/invitations/' + invitationId, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'accepted' }),
    })
    expect(response.status).toBe(404)
    expect(await response.text()).not.toContain('private')
  })
  it('возвращает предусмотренный контрактом отказ при отсутствии профиля создателя', async () => {
    partners.createInvitation.mockRejectedValueOnce(
      Object.assign(new Error('private'), { code: status.NOT_FOUND }),
    )
    const response = await fetch(base + '/api/v1/partners/invitations/' + invitationId, {
      method: 'POST',
      headers,
      body: JSON.stringify({ recipientEmail: 'other@example.test' }),
    })
    expect(response.status).toBe(503)
    expect(await response.text()).not.toContain('private')
  })
  it('отклоняет неверный Origin и недействительную сессию до вызова Partners', async () => {
    const path = base + '/api/v1/partners/invitations/' + invitationId
    expect(
      (
        await fetch(path, {
          method: 'DELETE',
          headers: { ...headers, origin: 'https://evil.test' },
        })
      ).status,
    ).toBe(403)
    expect(partners.revokeInvitation).not.toHaveBeenCalled()
    auth.validateSession.mockRejectedValueOnce(
      Object.assign(new Error('invalid'), { code: status.UNAUTHENTICATED }),
    )
    expect((await fetch(path, { method: 'DELETE', headers })).status).toBe(401)
    expect(partners.revokeInvitation).not.toHaveBeenCalled()
  })
})
