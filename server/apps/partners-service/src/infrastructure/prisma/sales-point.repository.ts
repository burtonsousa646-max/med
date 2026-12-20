import type { OfferOrganizationView, SalesPointRepository } from '../../application'
import type { PartnersDatabase } from './database.ts'

/** Собирает карточку только из данных Partners, не обращаясь к контактам представителя. */
export class PrismaSalesPointRepository implements SalesPointRepository {
  /** Использует общий пул сервиса. */
  constructor(private readonly db: PartnersDatabase) {}

  /** Сведения об организации и адреса относятся к одному снимку БД. */
  async findOrganization(
    organizationId: string,
    ids: string[],
  ): Promise<OfferOrganizationView | null> {
    return this.db.$transaction(
      async (tx) => {
        const organization = await tx.organization.findUnique({
          where: { id: organizationId },
          select: { id: true, inn: true, customerName: true, website: true },
        })
        if (!organization) return null

        const rows =
          ids.length === 0
            ? []
            : await tx.salesPoint.findMany({
                where: { organizationId, id: { in: ids } },
                select: { id: true, name: true, address: true },
                take: ids.length,
              })
        if (rows.length !== ids.length) return null

        // IN не задаёт порядок. Выбор кампании сохраняется даже после деактивации.
        const selected = new Map(rows.map((row) => [row.id, row]))
        const salesPoints = []
        for (const salesPointId of ids) {
          const point = selected.get(salesPointId)
          if (!point) return null
          salesPoints.push({ salesPointId, name: point.name, address: point.address })
        }
        return {
          organization: {
            organizationId: organization.id,
            inn: organization.inn,
            name: organization.customerName ?? '',
            ...(organization.website !== null && { website: organization.website }),
          },
          salesPoints,
        }
      },
      { isolationLevel: 'RepeatableRead' },
    )
  }

  /** Фильтрует по паре UUID до чтения состояния точки. */
  async findActivity(organizationId: string, id: string) {
    const row = await this.db.salesPoint.findUnique({
      where: { id, organizationId },
      select: { isActive: true },
    })
    return row?.isActive ?? null
  }
}
