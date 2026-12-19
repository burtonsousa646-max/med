export interface OfferBundle {
  campaign: {
    id: string
    organizationId: string
    salesPointIds: string[]
  }
  offer: {
    id: string
    sourceId: string
    type: 'purchase_promo_code'
    createdAt: Date
    startsAt: Date
    end: { date: string; instant?: never } | { date?: never; instant: Date }
    status: 'active' | 'stopped'
    title: string
    subtitle?: string
    promoCode: string
    discountPercent: number
    terms: string
    activationUrl?: string
  }
  visual: {
    id: string
    layout: string
    background: string
    colorScheme: string
    logo?: string
  }
}

export interface OfferRepository {
  save(bundle: OfferBundle): Promise<void>
  findByOfferId(offerId: string): Promise<OfferBundle | null>
}
