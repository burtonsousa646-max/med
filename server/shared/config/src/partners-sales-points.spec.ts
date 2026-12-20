import { describe, expect, it } from 'vitest'
import { ConfigurationError, readPartnersConfig } from './config.ts'

const base = {
  NODE_ENV: 'test',
  PARTNERS_DATABASE_URL: 'postgresql://localhost/partners_service_test',
}
const fingerprint = 'ab'.repeat(32)
const enabled = {
  ...base,
  PARTNERS_SALES_POINTS_GRPC_PORT: '50123',
  PARTNERS_SALES_POINTS_CLIENT_CERTIFICATES: JSON.stringify({ [fingerprint]: 'offers-service' }),
  PARTNERS_SALES_POINTS_TLS_CA_FILE: 'ca.pem',
  PARTNERS_SALES_POINTS_TLS_CERT_FILE: 'server.pem',
  PARTNERS_SALES_POINTS_TLS_KEY_FILE: 'server.key',
}

describe('Порт справочника точек Partners', () => {
  it('закрыт по умолчанию', () => {
    expect(readPartnersConfig(base).salesPoints).toBeUndefined()
  })

  it('отклоняет неполную конфигурацию и пересечение портов', () => {
    for (const name of Object.keys(enabled).filter((key) =>
      key.startsWith('PARTNERS_SALES_POINTS_'),
    )) {
      expect(() => readPartnersConfig({ ...enabled, [name]: undefined })).toThrow(
        ConfigurationError,
      )
    }
    for (const port of ['50054', '3004', '0', '65536']) {
      expect(() =>
        readPartnersConfig({ ...enabled, PARTNERS_SALES_POINTS_GRPC_PORT: port }),
      ).toThrow(ConfigurationError)
    }
  })

  it.each([
    '{}',
    'bad',
    '{"bad":"offers-service"}',
    JSON.stringify({ [fingerprint]: 'api-gateway' }),
    JSON.stringify({
      [fingerprint]: 'offers-service',
      [fingerprint.toUpperCase()]: 'campaign-launcher-service',
    }),
  ])('отклоняет некорректный список клиентов %#', (value) => {
    expect(() =>
      readPartnersConfig({ ...enabled, PARTNERS_SALES_POINTS_CLIENT_CERTIFICATES: value }),
    ).toThrow(ConfigurationError)
  })
})
