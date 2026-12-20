// Проверяет значения по умолчанию, границы настроек и защиту секретов в ошибках.
import { describe, expect, it } from 'vitest'
import {
  ConfigurationError,
  readGatewayConfig,
  readNotificationsConfig,
  readPartnersConfig,
  readSuggestionConfig,
} from './config.ts'

const valid = {
  UNLEASH_URL: 'http://127.0.0.1:4242/api',
  UNLEASH_API_TOKEN: 'synthetic-test-token',
}

describe('конфигурация доставки приглашений Partners', () => {
  const base = {
    NODE_ENV: 'test',
    PARTNERS_DATABASE_URL: 'postgresql://localhost/partners_service_test',
  }

  it('использует интервалы по умолчанию и безопасный тестовый транспорт', () => {
    expect(readPartnersConfig(base)).toMatchObject({
      notificationsTarget: '127.0.0.1:50055',
      notificationsTimeoutMs: 3000,
      deliveryPollIntervalMs: 1000,
      deliveryRetryIntervalMs: 5000,
      deliveryUnconfirmedIntervalMs: 10_000,
      invitationOrigin: 'http://localhost',
    })
  })

  it('проверяет target, интервалы и доверенный HTTPS-origin', () => {
    expect(
      readPartnersConfig({
        ...base,
        NODE_ENV: 'production',
        PARTNERS_NOTIFICATIONS_GRPC_TARGET: 'notifications:50055',
        PARTNERS_NOTIFICATIONS_TLS_CA_FILE: '/run/secrets/ca.pem',
        PARTNERS_NOTIFICATIONS_TLS_CERT_FILE: '/run/secrets/partners.pem',
        PARTNERS_NOTIFICATIONS_TLS_KEY_FILE: '/run/secrets/partners.key',
        PARTNERS_INVITATION_ORIGIN: 'https://partners.example.test',
        PARTNERS_DELIVERY_POLL_INTERVAL_MS: '250',
        PARTNERS_DELIVERY_RETRY_INTERVAL_MS: '2000',
        PARTNERS_DELIVERY_UNCONFIRMED_INTERVAL_MS: '10000',
      }),
    ).toMatchObject({
      invitationOrigin: 'https://partners.example.test',
      deliveryPollIntervalMs: 250,
      deliveryRetryIntervalMs: 2000,
      deliveryUnconfirmedIntervalMs: 10_000,
    })

    const invalid: [string, string][] = [
      ['PARTNERS_NOTIFICATIONS_GRPC_TARGET', 'https://notifications:50055'],
      ['PARTNERS_DELIVERY_POLL_INTERVAL_MS', '0'],
      ['PARTNERS_INVITATION_ORIGIN', 'http://partners.example.test'],
    ]
    for (const [key, value] of invalid) {
      expect(() => readPartnersConfig({ ...base, NODE_ENV: 'production', [key]: value })).toThrow(
        key,
      )
      expect(() =>
        readPartnersConfig({ ...base, NODE_ENV: 'production', [key]: value }),
      ).not.toThrow(value)
    }
  })
})

describe('Настройки транспорта нотификаций', () => {
  const notifications = {
    NOTIFICATIONS_DATABASE_URL: 'postgresql://localhost/notifications_test',
    NOTIFICATIONS_TLS_CA_FILE: 'ca.pem',
    NOTIFICATIONS_TLS_CERT_FILE: 'server.pem',
    NOTIFICATIONS_TLS_KEY_FILE: 'server.key',
    NOTIFICATIONS_HMAC_CURRENT: 'v1',
    NOTIFICATIONS_HMAC_KEYS: JSON.stringify({ v1: 'ff'.repeat(32) }),
    NOTIFICATIONS_CLIENT_CERTIFICATES: JSON.stringify({ ['ff'.repeat(32)]: 'test-service' }),
  }
  const postbox = {
    NOTIFICATIONS_POSTBOX_SENDER_CONFIG: 'test',
    NOTIFICATIONS_POSTBOX_FROM: 'sender@example.test',
    NOTIFICATIONS_POSTBOX_SUBJECT: 'Тест',
    NOTIFICATIONS_POSTBOX_CONFIGURATION_SET: 'test',
    NOTIFICATIONS_POSTBOX_IAM_TOKEN: 'synthetic-token',
  }

  const telegram = {
    NOTIFICATIONS_TELEGRAM_ACCOUNT_ID: '10001',
    NOTIFICATIONS_TELEGRAM_API_ID: '10002',
    NOTIFICATIONS_TELEGRAM_API_HASH: 'ff'.repeat(16),
    NOTIFICATIONS_TELEGRAM_SESSION: 'synthetic-session',
  }

  it('включает Telegram при наличии полного набора настроек', () => {
    expect(readNotificationsConfig(notifications).telegram).toBeUndefined()
    expect(readNotificationsConfig({ ...notifications, ...telegram }).telegram?.accountId).toBe(
      '10001',
    )
    expect(readNotificationsConfig({ ...notifications, ...telegram }).telegram?.apiId).toBe(10002)
  })

  it('отклоняет неверные настройки Telegram без раскрытия секрета', () => {
    const read = () =>
      readNotificationsConfig({
        ...notifications,
        ...telegram,
        NOTIFICATIONS_TELEGRAM_API_HASH: 'synthetic-secret',
      })
    expect(read).toThrow('NOTIFICATIONS_TELEGRAM_API_HASH')
    expect(read).not.toThrow('synthetic-secret')
  })

  it('использует адрес из окружения и оставляет адаптер выключенным без настроек', () => {
    expect(readNotificationsConfig(notifications).postbox).toBeUndefined()
    const endpoint = 'https://postbox.example.test:8443'
    expect(
      readNotificationsConfig({
        ...notifications,
        ...postbox,
        NOTIFICATIONS_POSTBOX_ENDPOINT: endpoint,
      }).postbox?.endpoint,
    ).toBe(endpoint)
  })

  it.each([
    '',
    'http://postbox.example.test',
    'https://user:synthetic-secret@postbox.example.test',
    'https://postbox.example.test/other',
  ])('отклоняет некорректный адрес без раскрытия его значения', (endpoint) => {
    const read = () =>
      readNotificationsConfig({
        ...notifications,
        ...postbox,
        NOTIFICATIONS_POSTBOX_ENDPOINT: endpoint,
      })
    expect(read).toThrow('NOTIFICATIONS_POSTBOX_ENDPOINT')
    expect(read).not.toThrow('synthetic-secret')
  })
})

describe('конфигурация gateway — K1', () => {
  it('проверяет обязательный адрес Partners при включённой интеграции', () => {
    expect(
      readGatewayConfig(
        { ...valid, GATEWAY_PARTNERS_GRPC_TARGET: 'partners:50054' },
        { partners: true },
      ).partners,
    ).toBe('partners:50054')
    for (const target of ['', 'https://partners:50054', 'partners:0', 'partners:65536']) {
      expect(() =>
        readGatewayConfig({ ...valid, GATEWAY_PARTNERS_GRPC_TARGET: target }, { partners: true }),
      ).toThrow('GATEWAY_PARTNERS_GRPC_TARGET')
    }
  })
  it('проверяет значения по умолчанию и запрещает изменение результата', () => {
    const config = readGatewayConfig(valid)
    expect(config.http.port).toBe(3000)
    expect(config).toMatchObject({
      env: 'development',
      version: '0.0.0',
      logLevel: 'info',
      shutdownTimeoutMs: 15000,
      http: { host: '0.0.0.0', port: 3000, requestTimeoutMs: 10000, bodyLimitBytes: 1048576 },
      grpc: { healthHost: '127.0.0.1', healthPort: 50050, callTimeoutMs: 3000 },
    })
    expect(Object.isFrozen(config.http)).toBe(true)
    expect(Object.isFrozen(config.grpc)).toBe(true)
    expect(Object.isFrozen(config)).toBe(true)
  })
  it.each([
    ['HTTP_PORT', '0'],
    ['HTTP_PORT', '65536'],
    ['HTTP_PORT', '1.5'],
    ['HTTP_HOST', 'localhost'],
    ['GRPC_HEALTH_PORT', '-1'],
    ['GRPC_HEALTH_HOST', 'localhost'],
    ['GRPC_CALL_TIMEOUT_MS', '10001'],
    ['HTTP_REQUEST_TIMEOUT_MS', '0'],
    ['HTTP_BODY_LIMIT_BYTES', '0'],
    ['SHUTDOWN_TIMEOUT_MS', '0'],
    ['LOG_LEVEL', 'trace'],
    ['NODE_ENV', 'secret-value'],
    ['APP_VERSION', ''],
    ['UNLEASH_URL', 'synthetic-secret'],
    ['UNLEASH_API_TOKEN', ''],
  ])('отклоняет неверную переменную %s без раскрытия значения', (key, value) => {
    expect(() => readGatewayConfig({ ...valid, [key]: value })).toThrow(ConfigurationError)
    expect(() => readGatewayConfig({ ...valid, [key]: value })).toThrow(key)
  })
  it('отклоняет debug в production и пересечение портов', () => {
    expect(() =>
      readGatewayConfig({ ...valid, NODE_ENV: 'production', LOG_LEVEL: 'debug' }),
    ).toThrow('LOG_LEVEL')
    expect(() => readGatewayConfig({ ...valid, HTTP_PORT: '50050' })).toThrow('HTTP_PORT')
  })
  it('разрешает одинаковые порты на разных непересекающихся адресах', () => {
    const config = readGatewayConfig({
      ...valid,
      HTTP_HOST: '127.0.0.1',
      GRPC_HEALTH_HOST: '127.0.0.2',
      HTTP_PORT: '50050',
    })
    expect(config.http.port).toBe(config.grpc.healthPort)
  })
  it('принимает допустимые граничные значения', () => {
    const config = readGatewayConfig({
      ...valid,
      HTTP_PORT: '65535',
      GRPC_HEALTH_PORT: '1',
      HTTP_REQUEST_TIMEOUT_MS: '1',
      GRPC_CALL_TIMEOUT_MS: '1',
      HTTP_BODY_LIMIT_BYTES: '2147483647',
      SHUTDOWN_TIMEOUT_MS: '2147483647',
    })
    expect(config.grpc.callTimeoutMs).toBe(1)
    expect(config.http.bodyLimitBytes).toBe(2147483647)
  })
  it('не раскрывает секрет неверной конфигурации', () => {
    expect(() => readGatewayConfig({ ...valid, UNLEASH_URL: 'synthetic-password' })).not.toThrow(
      'synthetic-password',
    )
  })
})

const suggestionEnv = {
  NODE_ENV: 'test',
  SUGGESTION_PROVIDER: 'stub',
  SUGGESTION_CACHE_REDIS_URL: 'redis://127.0.0.1:6381',
  SUGGESTION_CACHE_HMAC_SECRET: 'synthetic-cache-secret-at-least-32-characters',
}
it('R7.3: stub не требует cloud-ключей; production их не подменяет', () => {
  expect(readSuggestionConfig(suggestionEnv).provider).toBe('stub')
  expect(() => readSuggestionConfig({ ...suggestionEnv, NODE_ENV: 'production' })).toThrow()
  expect(() =>
    readSuggestionConfig({ ...suggestionEnv, SUGGESTION_PROVIDER: 'dadata-cloud' }),
  ).toThrow('DADATA_CLOUD_API_KEY')
})
it.each([
  ['SUGGESTION_CACHE_TTL_SEC', '86401'],
  ['SUGGESTION_TIMEOUT_MS', '0'],
  ['SUGGESTION_CACHE_HMAC_SECRET', 'short'],
  ['HTTP_PORT', '50051'],
  ['SUGGESTION_PROVIDER', 'wrong'],
])('отклоняет неверную настройку сервиса %s', (key, value) => {
  expect(() => readSuggestionConfig({ ...suggestionEnv, [key]: value })).toThrow(key)
})
it('R8.5: читает изменяемый RPS и запрещает wildcard-прокси', () => {
  const env = {
    ...valid,
    SUGGESTION_GRPC_TARGET: '127.0.0.1:50051',
    SUGGESTION_RATE_REDIS_URL: 'redis://127.0.0.1:6380',
    SUGGESTION_RATE_HMAC_SECRET: 'synthetic-rate-secret-at-least-32-characters',
  }
  expect(readGatewayConfig(env, { suggestions: true }).suggestions?.rps).toBe(5)
  expect(
    readGatewayConfig({ ...env, SUGGESTION_RATE_LIMIT_RPS: '2' }, { suggestions: true }).suggestions
      ?.rps,
  ).toBe(2)
  expect(() =>
    readGatewayConfig({ ...env, GATEWAY_TRUSTED_PROXY_CIDRS: '0.0.0.0/0' }, { suggestions: true }),
  ).toThrow('GATEWAY_TRUSTED_PROXY_CIDRS')
})

describe('конфигурация входа Gateway', () => {
  const authEnv = {
    ...valid,
    AUTH_GRPC_TARGET: '127.0.0.1:50053',
    AUTH_RATE_REDIS_URL: 'redis://127.0.0.1:6382',
    AUTH_VISITOR_COOKIE_SECRET: 'synthetic-cookie-secret-at-least-32-characters',
    AUTH_RATE_HMAC_SECRET: 'synthetic-rate-secret-at-least-32-characters',
    AUTH_TRUSTED_ORIGINS: 'https://landing.example.test,https://app.example.test',
  }
  it('читает адреса и доверенные источники только при включении Auth', () => {
    expect(readGatewayConfig(authEnv, { auth: true }).auth?.origins).toEqual([
      'https://landing.example.test',
      'https://app.example.test',
    ])
    expect(readGatewayConfig(valid).auth).toBeUndefined()
  })
  it('требует scope в production и не позволяет делить Redis ограничителя подсказок', () => {
    expect(() => readGatewayConfig({ ...authEnv, NODE_ENV: 'production' }, { auth: true })).toThrow(
      'AUTH_RATE_SCOPE',
    )
    expect(
      readGatewayConfig(
        { ...authEnv, NODE_ENV: 'production', AUTH_RATE_SCOPE: 'prod' },
        { auth: true },
      ).auth?.rateScope,
    ).toBe('prod')
    expect(() =>
      readGatewayConfig(
        {
          ...authEnv,
          SUGGESTION_GRPC_TARGET: '127.0.0.1:50051',
          SUGGESTION_RATE_REDIS_URL: 'redis://127.0.0.1:6382/1',
          SUGGESTION_RATE_HMAC_SECRET: 'synthetic-rate-secret-at-least-32-characters',
        },
        { auth: true, suggestions: true },
      ),
    ).toThrow('AUTH_RATE_REDIS_URL')
  })
  it.each([
    ['AUTH_GRPC_TARGET', '127.0.0.1:0'],
    ['AUTH_RATE_REDIS_URL', 'https://example.test'],
    ['AUTH_VISITOR_COOKIE_SECRET', 'short'],
    ['AUTH_RATE_HMAC_SECRET', 'short'],
    ['AUTH_TRUSTED_ORIGINS', 'https://user@example.test'],
    ['AUTH_TRUSTED_ORIGINS', 'https://example.test/path'],
    ['AUTH_TRUSTED_ORIGINS', 'null'],
    ['AUTH_NETWORK_LIMIT', '0'],
    ['AUTH_RATE_SCOPE', 'bad scope'],
  ])('отклоняет неверный параметр %s', (name, value) => {
    expect(() => readGatewayConfig({ ...authEnv, [name]: value }, { auth: true })).toThrow(name)
  })
})

it('004/T5 — проверяет адрес Launcher и использует его локальный порт по умолчанию', () => {
  expect(readGatewayConfig(valid).launcher).toBe('127.0.0.1:50056')
  expect(
    readGatewayConfig({ ...valid, GATEWAY_CAMPAIGN_LAUNCHER_GRPC_TARGET: 'launcher:50100' })
      .launcher,
  ).toBe('launcher:50100')
  for (const target of ['', 'https://launcher:50056', 'launcher:0', 'launcher:65536']) {
    expect(() =>
      readGatewayConfig({ ...valid, GATEWAY_CAMPAIGN_LAUNCHER_GRPC_TARGET: target }),
    ).toThrow('GATEWAY_CAMPAIGN_LAUNCHER_GRPC_TARGET')
  }
})
