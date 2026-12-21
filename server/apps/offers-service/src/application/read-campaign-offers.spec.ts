import { randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { ReadCampaignOffers } from './read-campaign-offers.ts'

const key = { organizationId: randomUUID(), campaignId: randomUUID(), offerId: randomUUID() }

it('проверяет формат, границы и дубли до чтения базы', async () => {
  const read = vi.fn()
  const service = new ReadCampaignOffers(randomUUID(), { read })
  const oversized = Array.from({ length: 101 }, () => ({ ...key, offerId: randomUUID() }))
  for (const keys of [
    [],
    oversized,
    [key, { ...key, offerId: key.offerId.toUpperCase() }],
    [{ ...key, organizationId: 'abc' }],
    [{ ...key, campaignId: '' }],
    [{ ...key, offerId: '00000000-0000-0000-0000-000000000000' }],
  ]) {
    await expect(service.execute(keys)).rejects.toMatchObject({ reason: 'invalid' })
  }
  expect(read).not.toHaveBeenCalled()
})

it('берёт источник из настроек и не выдаёт неполный пакет', async () => {
  const sourceId = randomUUID()
  const read = vi.fn().mockResolvedValue([])
  const service = new ReadCampaignOffers(sourceId, { read })
  await expect(service.execute([key])).rejects.toMatchObject({ reason: 'missing' })
  expect(read).toHaveBeenCalledWith(sourceId, [key])
})
