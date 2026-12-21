import type { CabinetOffer, CampaignReader } from '../../application/read-campaign-offers.ts'
import type { CampaignKey } from '../../domain/campaign-keys.ts'
import { Prisma, type PrismaClient } from './generated/client.ts'

/** Поля даты и времени окончания преобразуются в один из двух вариантов сценария. */
type StoredOffer = Omit<CabinetOffer, 'key' | 'end' | 'visualId'> &
  CampaignKey & {
    visualId: string | null
    endDate: Date | null
    endMicros: bigint | null
  }

/** Неполное оформление означает ошибку хранения, а не отсутствие прав. */
function toOffer(row: StoredOffer): CabinetOffer {
  const { organizationId, campaignId, offerId, endDate, endMicros, visualId, ...fields } = row
  if (!visualId) throw new Error('Отсутствует оформление оффера')
  const key = { organizationId, campaignId, offerId }
  if (endDate && endMicros === null)
    return { ...fields, visualId, key, end: { date: endDate.toISOString().slice(0, 10) } }
  if (!endDate && endMicros !== null)
    return { ...fields, visualId, key, end: { micros: endMicros } }
  throw new Error('Неверный срок действия оффера')
}

/** Выборка для Launcher отделена от чтения одного комплекта и от публичной витрины. */
export class PrismaCampaignReader implements CampaignReader {
  /** Использует общий пул Offers. */
  constructor(private readonly db: PrismaClient) {}

  /** Позиция сохраняет порядок ключей, а выборка массива точек не размножает строки оформления. */
  async read(sourceId: string, keys: readonly CampaignKey[]) {
    const tuples = keys.map(
      ({ organizationId, campaignId, offerId }, position) =>
        Prisma.sql`(${position}::int, ${organizationId}::uuid, ${campaignId}::uuid, ${offerId}::uuid)`,
    )
    const rows = await this.db.$queryRaw<StoredOffer[]>`
      WITH requested(position, organization_id, campaign_id, offer_id) AS (
        VALUES ${Prisma.join(tuples)}
      )
      SELECT
        c.organization_id AS "organizationId", c.id AS "campaignId", o.id AS "offerId",
        o.status, o.title, o.subtitle, o.terms, o.promo_code AS "promoCode",
        o.discount_percent AS "discountPercent", o.activation_url AS "activationUrl",
        (EXTRACT(EPOCH FROM o.starts_at) * 1000000)::bigint AS "startsMicros",
        o.end_date AS "endDate",
        (EXTRACT(EPOCH FROM o.end_instant) * 1000000)::bigint AS "endMicros",
        v.id AS "visualId", v.layout, v.background, v.color_scheme AS "colorScheme", v.logo,
        ARRAY(
          SELECT p.sales_point_id
          FROM campaign_sales_points p
          WHERE p.campaign_id = c.id
          ORDER BY p.sales_point_id
        ) AS "salesPointIds"
      FROM requested r
      JOIN campaigns c ON c.id = r.campaign_id AND c.organization_id = r.organization_id
      JOIN offers o ON o.id = r.offer_id AND o.campaign_id = c.id
        AND o.source_id = ${sourceId}::uuid
      LEFT JOIN offer_visuals v ON v.offer_id = o.id
      ORDER BY r.position
    `
    return rows.map(toOffer)
  }
}
