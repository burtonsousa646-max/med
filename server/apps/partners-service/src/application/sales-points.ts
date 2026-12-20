import { checkedId, ProfileError } from '../domain'
import type { SalesPointRepository } from './sales-point.repository.ts'

/** Данные для показа оффера и проверка выбора точки при оформлении кампании. */
export class SalesPoints {
  /** Получает источник актуальных данных Partners. */
  constructor(private readonly repository: SalesPointRepository) {}

  /** Проверяет UUID до обращения в базу, в том числе повторы с разным регистром. */
  async getOfferOrganization(organizationId: string, salesPointIds: string[]) {
    const organization = checkedId(organizationId)
    const ids = salesPointIds.map(checkedId)
    if (new Set(ids).size !== ids.length) throw new ProfileError('invalid_input')
    const result = await this.repository.findOrganization(organization, ids)
    if (!result) throw new ProfileError('not_found')
    return result
  }

  /** Неактивная точка остаётся в организации и отличается от отсутствующей. */
  async checkSalesPointOrganization(organizationId: string, salesPointId: string) {
    const isActive = await this.repository.findActivity(
      checkedId(organizationId),
      checkedId(salesPointId),
    )
    if (isActive === null) throw new ProfileError('not_found')
    return { belongsToOrganization: true, isActive }
  }
}
