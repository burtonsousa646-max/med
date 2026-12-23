import { expect, it } from 'vitest'
import { readOffersConfig } from './config.ts'

const base = { OFFERS_DATABASE_URL: 'postgresql://localhost/test' }
const cabinet = {
  ...base,
  OFFERS_CABINET_SOURCE_ID: '018f4ca0-f068-7762-8a00-000000004001',
  OFFERS_CABINET_LAUNCHER_FINGERPRINTS: 'aa'.repeat(32) + ',' + 'BB'.repeat(32),
  OFFERS_CABINET_TLS_CA_FILE: 'ca',
  OFFERS_CABINET_TLS_KEY_FILE: 'key',
  OFFERS_CABINET_TLS_CERT_FILE: 'cert',
}

it('закрывает порт без настроек и не принимает неполный комплект', () => {
  expect(readOffersConfig(base).cabinet).toBeUndefined()
  expect(() => readOffersConfig({ ...base, OFFERS_CABINET_GRPC_PORT: '50059' })).toThrow(
    'OFFERS_CABINET_TLS_CA_FILE',
  )
})

it('допускает ротацию сертификатов одного источника', () => {
  expect(readOffersConfig(cabinet).cabinet?.fingerprints).toEqual(
    new Set(['aa'.repeat(32), 'bb'.repeat(32)]),
  )
})

it.each([
  { OFFERS_CABINET_SOURCE_ID: 'bad' },
  { OFFERS_CABINET_LAUNCHER_FINGERPRINTS: '*' },
  { OFFERS_CABINET_GRPC_PORT: '50058' },
])('отклоняет неверную настройку %o', (override) => {
  expect(() => readOffersConfig({ ...cabinet, ...override })).toThrow()
})

const directory = {
  ...base,
  OFFERS_SALES_POINTS_GRPC_TARGET: 'partners:50123',
  OFFERS_SALES_POINTS_TLS_CA_FILE: 'ca',
  OFFERS_SALES_POINTS_TLS_KEY_FILE: 'client-key',
  OFFERS_SALES_POINTS_TLS_CERT_FILE: 'client-cert',
}

it('008/T6 — настройки справочника независимы от входящего порта кабинета', () => {
  expect(readOffersConfig(cabinet).salesPoints).toBeUndefined()
  expect(readOffersConfig(directory).cabinet).toBeUndefined()
  expect(readOffersConfig({ ...cabinet, ...directory }).salesPoints).toEqual({
    target: 'partners:50123',
    ca: 'ca',
    key: 'client-key',
    cert: 'client-cert',
    timeoutMs: 3000,
  })
  expect(
    readOffersConfig({ ...directory, OFFERS_SALES_POINTS_TIMEOUT_MS: '750' }).salesPoints
      ?.timeoutMs,
  ).toBe(750)
})

it.each([
  { ...base, OFFERS_SALES_POINTS_TIMEOUT_MS: '1' },
  { ...directory, OFFERS_SALES_POINTS_GRPC_TARGET: 'http://unexpected' },
  { ...directory, OFFERS_SALES_POINTS_TIMEOUT_MS: '0' },
  { ...directory, OFFERS_SALES_POINTS_TLS_KEY_FILE: '' },
])('008/T6 — отклоняет неполную или неверную настройку канала', (settings) => {
  expect(() => readOffersConfig(settings)).toThrow()
})
