import { PartnersGrpcClient } from '../src/partners/client.ts'
import { randomBytes, randomUUID } from 'node:crypto'
import { createServer, type AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readAuthConfig, readGatewayConfig } from '@platform/config'
import { describe, expect, it, vi } from 'vitest'
import { createAuthApp } from '../../auth-service/src/app.ts'
import { EncryptedCodes } from '../../auth-service/src/infrastructure/index.ts'
import {
  AUTH_DATABASE,
  type AuthDatabase,
} from '../../auth-service/src/infrastructure/prisma/index.ts'
import { ClientIdentityResolver } from '../src/client-identity/index.ts'
import { clearTestNamespace, establishTestGate, rateFixture } from './auth-rate-fixture.ts'
import { createGateway } from '../src/app.ts'
import { AuthGrpcClient } from '../src/auth/client.ts'
import { AUTH_ORIGINS } from '../src/auth/controller.ts'
import { VisitorCookies } from '../src/auth/cookies.ts'
import { EmailRateLimiter } from '../src/auth/limiter.ts'
import { AuthPolicy } from '../src/auth/policy.ts'
import { SuggestionGrpcClient } from '../src/clients/suggestion/index.ts'
import { createAppRegistry } from '../src/openapi/index.ts'

vi.mock('../../auth-service/src/infrastructure/grpc/notifications.ts', () => ({
  GrpcNotifications: class {
    send() {
      return Promise.reject(new Error('Тестовая доставка'))
    }
    onModuleDestroy() {}
  },
}))

async function availablePort() {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as AddressInfo).port
  await new Promise<void>((resolve, reject) =>
    server.close((error) => {
      if (error) reject(error)
      else resolve()
    }),
  )
  return port
}

describe('005: вход через HTTP Gateway и реальный Auth', () => {
  it('R1.1 R2.1 R3.4 R3.6 открывает, обновляет и отзывает сессию', async () => {
    const databaseUrl = process.env['TEST_AUTH_DATABASE_URL']
    if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith('_test'))
      throw new Error('Требуется отдельная тестовая база Auth')
    const codeKey = randomBytes(32)
    const grpc = { host: '127.0.0.1', port: await availablePort() }
    const authConfig = readAuthConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
      AUTH_DATABASE_URL: databaseUrl,
      AUTH_CODE_KEY: codeKey.toString('hex'),
      AUTH_NOTIFICATIONS_TLS_CA_FILE: 'test-ca',
      AUTH_NOTIFICATIONS_TLS_CERT_FILE: 'test-cert',
      AUTH_NOTIFICATIONS_TLS_KEY_FILE: 'test-key',
    })
    const service = await createAuthApp({
      ...authConfig,
      http: { host: '127.0.0.1', port: 0 },
      grpc,
    })
    const client = new AuthGrpcClient(`${grpc.host}:${grpc.port}`, 3000)
    const cookieSecret = randomBytes(32).toString('hex')
    const { settings, limiter } = rateFixture(cookieSecret, 13)
    const config = readGatewayConfig({
      UNLEASH_URL: 'http://127.0.0.1:1/api',
      UNLEASH_API_TOKEN: 'test',
      LOG_LEVEL: 'error',
    })
    const gateway = await createGateway({
      config,
      apps: createAppRegistry(pathToFileURL(resolve('dist/openapi') + '/')),
      authPolicy: new AuthPolicy(client, ['https://example.test']),
      testFlags: {},
      beforeRequest: () => Promise.resolve(),
      providers: [
        { provide: SuggestionGrpcClient, useValue: {} },
        { provide: PartnersGrpcClient, useValue: {} },
        { provide: AuthGrpcClient, useValue: client },
        { provide: EmailRateLimiter, useValue: limiter },
        { provide: VisitorCookies, useValue: new VisitorCookies(cookieSecret) },
        { provide: ClientIdentityResolver, useValue: new ClientIdentityResolver([]) },
        { provide: AUTH_ORIGINS, useValue: ['https://example.test'] },
      ],
    })
    const email = randomUUID() + '@example.test'
    const userId = randomUUID()
    const db = service.app.get<AuthDatabase>(AUTH_DATABASE)
    try {
      await limiter.connection.connect()
      await establishTestGate(limiter, settings)
      await service.listen()
      await gateway.app.listen(0, '127.0.0.1')
      gateway.health.markReady()
      const base = await gateway.app.getUrl()
      const headers = { origin: 'https://example.test', 'content-type': 'application/json' }
      const request = await fetch(base + '/api/v1/auth/email', {
        method: 'POST',
        headers,
        body: JSON.stringify({ email }),
      })
      expect(request.status).toBe(202)
      const challenge = await db.emailChallenge.findUniqueOrThrow({ where: { email } })
      const code = new EncryptedCodes(codeKey).open(email, challenge.sealedCode).toString('ascii')
      await db.authIdentity.create({
        data: { provider: 'email', subject: email, userId, registrationId: randomUUID() },
      })
      const login = await fetch(base + '/api/v1/auth/email', {
        method: 'POST',
        headers,
        body: JSON.stringify({ email, code }),
      })
      expect(login.status).toBe(204)
      const refresh = login.headers
        .getSetCookie()
        .find((value) => value.startsWith('refresh_token='))!
        .split(';')[0]!
      const sessionHeaders = { origin: 'https://example.test', cookie: refresh }
      expect(
        (
          await fetch(base + '/api/v1/auth/sessions/refresh', {
            method: 'POST',
            headers: sessionHeaders,
          })
        ).status,
      ).toBe(204)
      expect(
        (await fetch(base + '/api/v1/auth/sessions', { method: 'DELETE', headers: sessionHeaders }))
          .status,
      ).toBe(204)
      expect(
        (
          await fetch(base + '/api/v1/auth/sessions/refresh', {
            method: 'POST',
            headers: sessionHeaders,
          })
        ).status,
      ).toBe(401)
    } finally {
      await gateway.close()
      client.close()
      await clearTestNamespace(limiter, settings)
      limiter.connection.close()
      await db.emailChallenge.deleteMany({ where: { email } })
      await db.authIdentity.deleteMany({ where: { provider: 'email', subject: email } })
      await db.authSession.deleteMany({ where: { userId } })
      await service.close()
    }
  })
})
