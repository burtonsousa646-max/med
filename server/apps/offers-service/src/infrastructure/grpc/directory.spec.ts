import { status } from '@grpc/grpc-js'
import { expect, it, vi } from 'vitest'
import { DirectoryUnavailable } from '../../application/ports'
import { GrpcDirectory } from './directory.ts'
import { organizationView } from './view.ts'

const selection = { organizationId: 'org', salesPointIds: ['a', 'b'] }
const organization = { organizationId: 'org', inn: '1234567890', name: '' }
const first = { salesPointId: 'a', name: 'А', address: 'Москва' }
const second = { ...first, salesPointId: 'b' }

it('R7.1–5 — восстанавливает порядок выбора и пропускает только публичные поля', () => {
  const source = { ...organization, phone: 'скрыт', email: 'скрыт' }
  const extra = { ...first, isActive: false, revision: 5 }
  expect(
    organizationView(selection, { organization: source, salesPoints: [second, extra] }),
  ).toStrictEqual({ organization, salesPoints: [first, second] })
})

it.each([
  { organization: undefined, salesPoints: [first, second] },
  { organization: { ...organization, organizationId: 'other' }, salesPoints: [first, second] },
  { organization, salesPoints: [first] },
  { organization, salesPoints: [first, first] },
  { organization, salesPoints: [first, { ...second, salesPointId: 'other' }] },
  { organization, salesPoints: [first, second, first] },
])('R7 — неполный или подменённый ответ прерывает чтение целиком', (response) => {
  expect(() => organizationView(selection, response)).toThrow(DirectoryUnavailable)
})

it('без настроек выдача закрыта и диагностика не раскрывает выбор', async () => {
  vi.useFakeTimers()
  const event = vi.fn()
  const client = new GrpcDirectory(undefined, { event })
  try {
    await expect(client.read(selection, Date.now() + 1000)).rejects.toThrow(DirectoryUnavailable)
  } finally {
    vi.useRealTimers()
  }
  expect(event).toHaveBeenCalledWith('request', {
    provider: 'partners-service',
    method: 'GetOfferOrganization',
    status: status.UNAVAILABLE,
    durationMs: 0,
  })
})

it('нечитаемые файлы mTLS не позволяют запустить клиент', () => {
  expect(
    () =>
      new GrpcDirectory(
        { target: 'localhost:1234', ca: '', key: '', cert: '', timeoutMs: 1 },
        { event: vi.fn() },
      ),
  ).toThrow()
})
