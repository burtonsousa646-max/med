/** Публичные сведения организации и выбранных точек без контактов и признака активности. */
export interface OfferOrganizationView {
  organization: {
    organizationId: string
    inn: string
    name: string
    website?: string
  }
  salesPoints: { salesPointId: string; name: string; address: string }[]
}

/** Читает данные одной организации. Отсутствие и чужая принадлежность неразличимы. */
export interface SalesPointRepository {
  /** Возвращает весь запрошенный набор в исходном порядке либо null. */
  findOrganization(organizationId: string, ids: string[]): Promise<OfferOrganizationView | null>

  /** Для принадлежащей организации точки возвращает активность, иначе null. */
  findActivity(organizationId: string, id: string): Promise<boolean | null>
}
