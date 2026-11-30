// Зависимости тестового окружения Gateway и сервиса подсказок.
export { readGatewayConfig, readSuggestionConfig } from '@server/shared/config/src'
export { createSuggestionApp } from '@server/apps/suggestion-service/src'
export { createGateway } from '@server/apps/api-gateway/src'
export { createAppRegistry } from '@server/apps/api-gateway/src/openapi'
export { SuggestionGrpcClient } from '@server/apps/api-gateway/src/clients/suggestion'
export { RedisRateLimiter, RateLimitedError } from '@server/apps/api-gateway/src/rate-limit'
export { ClientIdentityResolver } from '@server/apps/api-gateway/src/client-identity'
