import type { GetOfferOrganizationResponse } from '@platform/contracts/partners/v1/partners'
import {
  DirectoryUnavailable,
  type OrganizationView,
  type Selection,
} from '../../application/ports'

/** Сверяет весь набор до выдачи. Перечисление полей защищает от утечки при расширении Partners. */
export function organizationView(
  selection: Selection,
  response: GetOfferOrganizationResponse,
): OrganizationView {
  const { organizationId, salesPointIds } = selection
  const { organization, salesPoints } = response
  if (
    !organization ||
    organization.organizationId !== organizationId ||
    !organization.inn ||
    typeof organization.name !== 'string' ||
    salesPoints.length !== salesPointIds.length
  )
    throw new DirectoryUnavailable()
  const byId = new Map(salesPoints.map((point) => [point.salesPointId, point]))
  if (byId.size !== salesPointIds.length || new Set(salesPointIds).size !== salesPointIds.length)
    throw new DirectoryUnavailable()
  const { inn, name, website } = organization
  return {
    organization: { organizationId, inn, name, ...(website !== undefined && { website }) },
    salesPoints: salesPointIds.map((salesPointId) => {
      const point = byId.get(salesPointId)
      if (!point || !point.name || !point.address) throw new DirectoryUnavailable()
      return { salesPointId, name: point.name, address: point.address }
    }),
  }
}
