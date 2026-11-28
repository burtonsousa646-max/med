import { createCipheriv, createHash, randomBytes, randomUUID } from 'node:crypto'
import { createServer, type AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { Verifier } from '@pact-foundation/pact'
import { describe, it, vi } from 'vitest'
import { readAuthConfig } from '../../../../server/shared/config/src/index.ts'
import { createAuthApp } from '../../../../server/apps/auth-service/src/app.ts'
import {
  AUTH_DATABASE,
  type AuthDatabase,
} from '../../../../server/apps/auth-service/src/infrastructure/prisma/index.ts'

vi.mock('../../../../server/apps/auth-service/src/infrastructure/grpc/notifications.ts', () => ({
  GrpcNotifications: class {
    send() {
      return Promise.reject(new Error('Тестовая доставка'))
    }
    onModuleDestroy() {}
  },
}))

/** Резервирует порт реального сервера Auth для Pact. */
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

const email = 'person@example.test'
const access = 'a'.repeat(43)
const refresh = 'r'.repeat(43)
const userId = '018f4ca0-f068-7762-8a00-000000000002'
const sessionId = '018f4ca0-f068-7762-8a00-000000000003'
const hash = (value: string) => createHash('sha256').update(value).digest('hex')

/** Создаёт шифротекст известного синтетического кода, как в реальном хранилище Auth. */
function sealedCode(key: Buffer): string {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  cipher.setAAD(Buffer.from(email))
  const encrypted = Buffer.concat([cipher.update('123456', 'ascii'), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64')
}

describe('Auth выполняет контракт Gateway', () => {
  it('обслуживает пять операций с реальной базой и gRPC', async () => {
    const databaseUrl = process.env['TEST_AUTH_DATABASE_URL']
    if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith('_test'))
      throw new Error('Требуется отдельная тестовая база Auth')
    const key = randomBytes(32)
    const config = readAuthConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
      AUTH_DATABASE_URL: databaseUrl,
      AUTH_CODE_KEY: key.toString('hex'),
      AUTH_NOTIFICATIONS_TLS_CA_FILE: 'test-ca',
      AUTH_NOTIFICATIONS_TLS_CERT_FILE: 'test-cert',
      AUTH_NOTIFICATIONS_TLS_KEY_FILE: 'test-key',
    })
    const grpc = { host: '127.0.0.1', port: await availablePort() }
    const service = await createAuthApp({ ...config, http: { host: '127.0.0.1', port: 0 }, grpc })
    const db = service.app.get<AuthDatabase>(AUTH_DATABASE)
    try {
      await service.listen()
      await new Verifier({
        provider: 'auth-service',
        providerBaseUrl: await service.app.getUrl(),
        transports: [{ protocol: 'grpc', port: grpc.port }],
        pactUrls: [
          fileURLToPath(
            new URL('../../../pacts/grpc/api-gateway-auth-service.json', import.meta.url),
          ),
        ],
        stateHandlers: {
          'адрес готов к выпуску кода': async () => {
            await db.emailChallenge.deleteMany({ where: { email } })
          },
          'проверочный код действителен': async () => {
            await db.emailChallenge.deleteMany({ where: { email } })
            await db.authIdentity.deleteMany({ where: { provider: 'email', subject: email } })
            await db.authIdentity.create({
              data: { provider: 'email', subject: email, registrationId: randomUUID(), userId },
            })
            await db.emailChallenge.create({
              data: {
                id: randomUUID(),
                email,
                sealedCode: sealedCode(key),
                expiresAt: new Date(Date.now() + 600_000),
                lastSentAt: new Date(Date.now() - 60_000),
              },
            })
          },
          'сессия активна': async () => {
            await db.authSession.deleteMany({ where: { id: sessionId } })
            await db.authSession.create({
              data: {
                id: sessionId,
                userId,
                verifiedEmail: email,
                refreshHash: hash(refresh),
                lastActivityAt: new Date(),
                accessTokens: {
                  create: { hash: hash(access), expiresAt: new Date(Date.now() + 600_000) },
                },
              },
            })
          },
        },
      }).verifyProvider()
    } finally {
      try {
        await db.emailChallenge.deleteMany({ where: { email } })
        await db.authIdentity.deleteMany({ where: { provider: 'email', subject: email } })
        await db.authSession.deleteMany({ where: { userId } })
      } finally {
        await service.close()
      }
    }
  }, 30_000)
})
