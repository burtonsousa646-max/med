import { createHash, randomBytes } from 'node:crypto'
import { EmailRateLimiter, type AuthRateSettings } from '../src/auth/limiter.ts'

/** Отдельный namespace и искусственное ранее прогретое состояние только для тестов. */
export function rateFixture(
  cookieSecret: string,
  database: 11 | 12 | 13,
): {
  settings: AuthRateSettings
  limiter: EmailRateLimiter
} {
  const url = new URL(process.env['TEST_AUTH_RATE_REDIS_URL'] ?? 'redis://127.0.0.1:6382')
  url.pathname = `/${database}`
  const settings = {
    url: url.toString(),
    timeoutMs: 1000,
    rateSecret: randomBytes(32).toString('hex'),
    cookieSecret,
    scope: 'test-' + randomBytes(8).toString('hex'),
    networkLimit: 120,
  }
  return { settings, limiter: new EmailRateLimiter(settings) }
}
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
export function testFingerprint(settings: AuthRateSettings): string {
  return hash(
    JSON.stringify([
      'auth-rate-v1',
      settings.scope,
      settings.networkLimit,
      15,
      7_200_000,
      hash(settings.rateSecret),
      hash(settings.cookieSecret),
    ]),
  )
}
export async function establishTestGate(
  limiter: EmailRateLimiter,
  settings: AuthRateSettings,
): Promise<void> {
  await limiter.connection.current().set('auth-rate:gate', `${testFingerprint(settings)}:0`)
}
export async function clearTestNamespace(
  limiter: EmailRateLimiter,
  settings: AuthRateSettings,
): Promise<void> {
  const client = limiter.connection.current()
  const keys = await client.keys(`auth-rate:${settings.scope}:*`)
  await client.del([...keys, 'auth-rate:gate'])
}
