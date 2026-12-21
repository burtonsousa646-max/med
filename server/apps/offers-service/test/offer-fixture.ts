import { randomUUID } from 'node:crypto'
import type { OfferBundle } from '../src/application/offer-repository.ts'

/** У каждого теста свои идентификаторы и независимый комплект. */
export function bundle(): OfferBundle {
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
