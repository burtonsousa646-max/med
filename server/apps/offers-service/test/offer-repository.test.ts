import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { OfferBundle } from '../src/application/offer-repository.ts'
import { createDatabase } from '../src/infrastructure/prisma/database.ts'
import { PrismaOfferRepository } from '../src/infrastructure/prisma/offer-repository.ts'

const url = process.env['TEST_OFFERS_DATABASE_URL']
if (!url) throw new Error('Не задан TEST_OFFERS_DATABASE_URL')
const db = createDatabase(url, 5000)
const repository = new PrismaOfferRepository(db)

function bundle(): OfferBundle {
  return {
    campaign: { id: randomUUID(), organizationId: randomUUID(), salesPointIds: [randomUUID()] },
    offer: {
      id: randomUUID(),
      sourceId: randomUUID(),
      type: 'purchase_promo_code',
      createdAt: new Date('2026-12-01T12:00:00Z'),
      startsAt: new Date('2026-12-02T00:00:00Z'),
      end: { date: '2027-01-01' },
      status: 'active',
      title: 'Оффер',
      promoCode: 'BEE600',
      discountPercent: 10,
      terms: 'Условия',
    },
    visual: { id: randomUUID(), layout: 'card', background: 'blue', colorScheme: 'default' },
  }
}

beforeAll(async () => {
  await db.$connect()
})
afterAll(async () => {
  await db.$disconnect()
})

describe('Хранение комплекта', () => {
  it('сохраняет и читает дату окончания и необязательные поля', async () => {
    const input = bundle()
    await repository.save(input)
    expect(await repository.findByOfferId(input.offer.id)).toEqual(input)
  })

  it('сохраняет точное время и необязательные поля', async () => {
    const input = bundle()
    input.offer.end = { instant: new Date('2027-01-01T10:00:00Z') }
    input.offer.subtitle = 'Подзаголовок'
    input.offer.activationUrl = 'https://example.org'
    input.visual.logo = 'logo'
    await repository.save(input)
    expect(await repository.findByOfferId(input.offer.id)).toEqual(input)
  })

  it('откатывает кампанию при неверной скидке или повторе точки', async () => {
    const invalid = bundle()
    invalid.offer.discountPercent = 0
    await expect(repository.save(invalid)).rejects.toThrow()
    expect(await db.campaign.findUnique({ where: { id: invalid.campaign.id } })).toBeNull()
    const repeated = bundle()
    repeated.campaign.salesPointIds.push(repeated.campaign.salesPointIds[0]!)
    await expect(repository.save(repeated)).rejects.toThrow()
    expect(await db.campaign.findUnique({ where: { id: repeated.campaign.id } })).toBeNull()
  })

  it('отклоняет оба варианта окончания и отсутствие оформления', async () => {
    const input = bundle()
    await repository.save(input)
    await expect(
      db.offer.update({ where: { id: input.offer.id }, data: { endInstant: new Date() } }),
    ).rejects.toThrow()
    await expect(
      db.offer.update({ where: { id: input.offer.id }, data: { endDate: null } }),
    ).rejects.toThrow()
    const missing = bundle()
    await expect(
      repository.save({ ...missing, visual: undefined } as unknown as OfferBundle),
    ).rejects.toThrow()
    expect(await db.campaign.findUnique({ where: { id: missing.campaign.id } })).toBeNull()
    for (const field of ['campaign', 'offer'] as const) {
      const incomplete = bundle()
      await expect(
        repository.save({ ...incomplete, [field]: undefined }),
      ).rejects.toThrow()
      expect(await db.campaign.findUnique({ where: { id: incomplete.campaign.id } })).toBeNull()
    }
  })
  it('сохраняет ограничения уникальности связей и откатывает повторный комплект', async () => {
    const original = bundle()
    await repository.save(original)
    const duplicate = bundle()
    duplicate.offer.id = original.offer.id
    await expect(repository.save(duplicate)).rejects.toThrow()
    expect(await db.campaign.findUnique({ where: { id: duplicate.campaign.id } })).toBeNull()
    await expect(
      db.offer.create({
        data: {
          id: randomUUID(),
          campaignId: original.campaign.id,
          sourceId: randomUUID(),
          type: 'purchase_promo_code',
          createdAt: new Date(),
          startsAt: new Date(),
          endDate: new Date('2027-01-01'),
          status: 'active',
          title: '',
          promoCode: '',
          discountPercent: 1,
          terms: '',
        },
      }),
    ).rejects.toThrow()
    await expect(
      db.offerVisual.create({
        data: {
          id: randomUUID(),
          offerId: original.offer.id,
          layout: '',
          background: '',
          colorScheme: '',
        },
      }),
    ).rejects.toThrow()
  })

  it('возвращает null для отсутствующего оффера и поддерживает пустой список точек', async () => {
    expect(await repository.findByOfferId(randomUUID())).toBeNull()
    const input = bundle()
    input.campaign.salesPointIds = []
    await repository.save(input)
    expect(await repository.findByOfferId(input.offer.id)).toEqual(input)
  })
})
