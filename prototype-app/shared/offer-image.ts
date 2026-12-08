export type OfferImageInput = { category: string; title: string; description?: string; variant: number; placement?: 'mobile-promo' }
export const maxCreativeDescription = 2000

export function isOfferImageInput(value: unknown): value is OfferImageInput {
  if (!value || typeof value !== 'object') return false
  const input = value as OfferImageInput
  return typeof input.category === 'string' && input.category.trim().length >= 3 && input.category.length <= 100
    && typeof input.title === 'string' && input.title.trim().length >= 5 && input.title.length <= 90
    && (input.description === undefined || typeof input.description === 'string' && input.description.length <= maxCreativeDescription)
    && (input.placement === undefined || input.placement === 'mobile-promo')
    && Number.isSafeInteger(input.variant) && input.variant >= 0 && input.variant < 1_000_000
}

type CatalogGroup = { categories: string[]; files: string[] }

export function demoOfferVariant(catalog: Record<string, CatalogGroup>, input: OfferImageInput) {
  const text = [input.category, input.description].filter(Boolean).join(' ').toLowerCase()
  const group = Object.values(catalog).find(group => group.categories.some(word => text.includes(word.toLowerCase())))
  return group?.files[input.variant % group.files.length]
}
