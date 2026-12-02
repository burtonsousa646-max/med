import type { OfferBundle, OfferRepository } from '../../application/offer-repository.ts'
import type { PrismaClient } from './generated/client.ts'

export class PrismaOfferRepository implements OfferRepository {
  constructor(private readonly db: PrismaClient) {}

  async save(bundle: OfferBundle): Promise<void> {
    const parts: Partial<OfferBundle> = bundle
    if (!parts.campaign || !parts.offer || !parts.visual) {
      throw new Error('Для сохранения нужны кампания, оффер и оформление')
    }

    const { campaign, offer, visual } = bundle
    await this.db.$transaction(async (tx) => {
      await tx.campaign.create({
        data: {
          id: campaign.id,
          organizationId: campaign.organizationId,
          salesPoints: { create: campaign.salesPointIds.map((salesPointId) => ({ salesPointId })) },
        },
      })
      await tx.offer.create({
        data: {
          id: offer.id,
          campaignId: campaign.id,
          sourceId: offer.sourceId,
          type: offer.type,
          createdAt: offer.createdAt,
          startsAt: offer.startsAt,
          endDate:
            offer.end.date === undefined ? null : new Date(offer.end.date + 'T00:00:00.000Z'),
          endInstant: offer.end.instant ?? null,
          status: offer.status,
          title: offer.title,
          subtitle: offer.subtitle,
          promoCode: offer.promoCode,
          discountPercent: offer.discountPercent,
          terms: offer.terms,
          activationUrl: offer.activationUrl,
          visual: { create: visual },
        },
      })
    })
  }

  async findByOfferId(offerId: string): Promise<OfferBundle | null> {
    const row = await this.db.offer.findUnique({
      where: { id: offerId },
      include: { campaign: { include: { salesPoints: true } }, visual: true },
    })
    if (!row) return null
    if (!row.visual || (row.endDate === null) === (row.endInstant === null)) {
      throw new Error('Сохранённый комплект оффера неполон')
    }
    if (
      row.type !== 'purchase_promo_code' ||
      (row.status !== 'active' && row.status !== 'stopped')
    ) {
      throw new Error('Сохранённый комплект содержит неизвестный тип или статус')
    }
    const end = row.endDate
      ? { date: row.endDate.toISOString().slice(0, 10) }
      : { instant: row.endInstant as Date }
    return {
      campaign: {
        id: row.campaign.id,
        organizationId: row.campaign.organizationId,
        salesPointIds: row.campaign.salesPoints.map((point) => point.salesPointId).sort(),
      },
      offer: {
        id: row.id,
        sourceId: row.sourceId,
        type: row.type,
        createdAt: row.createdAt,
        startsAt: row.startsAt,
        end,
        status: row.status,
        title: row.title,
        ...(row.subtitle === null ? {} : { subtitle: row.subtitle }),
        promoCode: row.promoCode,
        discountPercent: row.discountPercent,
        terms: row.terms,
        ...(row.activationUrl === null ? {} : { activationUrl: row.activationUrl }),
      },
      visual: {
        id: row.visual.id,
        layout: row.visual.layout,
        background: row.visual.background,
        colorScheme: row.visual.colorScheme,
        ...(row.visual.logo === null ? {} : { logo: row.visual.logo }),
      },
    }
  }
}
