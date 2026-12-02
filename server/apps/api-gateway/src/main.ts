import { AuthGrpcClient } from './auth/client.ts'
import { AUTH_ORIGINS } from './auth/controller.ts'
import { VisitorCookies } from './auth/cookies.ts'
import { EmailRateLimiter } from './auth/limiter.ts'
import { AuthPolicy } from './auth/policy.ts'
import { readGatewayConfig } from '@platform/config'
import { createPlatformLogger } from '@platform/logger'
import { createGateway } from './app.ts'
import { ClientIdentityResolver } from './client-identity'
import { SuggestionGrpcClient } from './clients/suggestion'
import { createAppRegistry } from './openapi'
import { RateDiagnostics, RateLimitedError, RedisRateLimiter } from './rate-limit'
import { PartnersGrpcClient } from './partners/client.ts'
let logger = createPlatformLogger({
  service: 'api-gateway',
  version: 'startup',
  env: 'startup',
  level: 'info',
})
let cleanup: () => void = () => {}
try {
  const config = readGatewayConfig(process.env, { suggestions: true, auth: true, partners: true })
  const settings = config.suggestions
  if (!settings || !config.auth || !config.partners) throw new Error('Не настроены зависимости')
  const partners = new PartnersGrpcClient(config.partners, config.grpc.callTimeoutMs)
  const auth = new AuthGrpcClient(config.auth.target, config.grpc.callTimeoutMs)
  const reporter = new RateDiagnostics(() => logger)
  const authLimiter = new EmailRateLimiter(
    {
      url: config.auth.redisUrl,
      timeoutMs: config.auth.redisTimeoutMs,
      rateSecret: config.auth.rateSecret,
      cookieSecret: config.auth.cookieSecret,
      scope: config.auth.rateScope,
      networkLimit: config.auth.networkLimit,
    },
    (result) => {
      reporter.record(result, result === 'auth_rate_allowed' ? 'info' : 'warn')
    },
  )
  const visitors = new VisitorCookies(config.auth.cookieSecret)
  const authPolicy = new AuthPolicy(auth, config.auth.origins)
  const limiter = new RedisRateLimiter(settings, (result) => {
    reporter.record(result)
  })
  const identities = new ClientIdentityResolver(settings.trustedProxies)
  const client = new SuggestionGrpcClient(settings.target, config.grpc.callTimeoutMs)
  cleanup = () => {
    limiter.connection.close()
    authLimiter.connection.close()
    auth.close()
    partners.close()
    client.close()
  }
  const gateway = await createGateway({
    config,
    apps: createAppRegistry(),
    authPolicy,
    providers: [
      { provide: SuggestionGrpcClient, useValue: client },
      { provide: AuthGrpcClient, useValue: auth },
      { provide: PartnersGrpcClient, useValue: partners },
      { provide: EmailRateLimiter, useValue: authLimiter },
      { provide: VisitorCookies, useValue: visitors },
      { provide: ClientIdentityResolver, useValue: identities },
      { provide: AUTH_ORIGINS, useValue: config.auth.origins },
    ],
    /** Проверяет общий лимит до обработки операции подсказок. */
    async beforeRequest(request, response, operation, scope) {
      if (operation.operation['x-suggestion-rate-limit'] !== true) return
      try {
        await limiter.assertAllowed(
          await identities.resolve(request),
          scope.requestId,
          scope.signal,
        )
      } catch (error) {
        if (error instanceof RateLimitedError)
          response.setHeader('Retry-After', String(error.retryAfterSeconds))
        throw error
      }
    },
    close: () => {
      cleanup()
      return Promise.resolve()
    },
  })
  logger = gateway.logger
  void authLimiter.connection.connect().catch(() => {
    logger.event('failure', {}, 'warn')
  })
  void limiter.connection.connect().catch(() => {
    reporter.record('rate_redis_unavailable')
  })
  await gateway.listen()
  logger.event('startup', {})
  let stopping = false
  const stop = () => {
    if (stopping) return
    stopping = true
    logger.event('shutdown', {})
    void gateway.close().then(
      () => {
        process.exit(0)
      },
      () => {
        process.exit(1)
      },
    )
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
} catch {
  cleanup()
  logger.event('failure', {}, 'error')
  process.exit(1)
}
