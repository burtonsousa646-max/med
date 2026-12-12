import { offerLayouts, type OfferDraft } from '../shared/campaign-offer.ts'
import type { MarketOffer } from '../shared/market.ts'
import { jsonArray, jsonObject, stringArray } from './json-data.ts'

const tones: readonly string[] = ['red', 'green', 'blue', 'violet', 'magenta', 'teal', 'dark', 'light']

/** Проверяет сохранённый оффер перед подготовкой карточки или постера. */
export function isStoredOffer(value: unknown): value is OfferDraft {
  const offer = jsonObject(value)
  return offer !== null
    && [offer.title, offer.promo, offer.discount, offer.until].every(field => typeof field === 'string')
    && typeof offer.tone === 'string' && tones.includes(offer.tone)
    && typeof offer.gift === 'boolean' && typeof offer.zoom === 'boolean'
    && (offer.background === undefined || typeof offer.background === 'string')
    && (offer.layout === undefined || typeof offer.layout === 'string' && Object.hasOwn(offerLayouts, offer.layout))
}

/** Проверяет оригинальные разделы карточки билайна для поиска и редактирования. */
export function isMarketSource(value: unknown): value is NonNullable<MarketOffer['source']> {
  const source = jsonObject(value)
  return source !== null
    && [source.name, source.url, source.fetchedAt, source.description, source.validity].every(field => typeof field === 'string')
    && jsonArray(source.sections) && source.sections.every(rawSection => {
      const section = jsonObject(rawSection)
      return section !== null && typeof section.title === 'string' && typeof section.text === 'string'
        && jsonArray(section.links) && section.links.every(rawLink => {
          const link = jsonObject(rawLink)
          return typeof link?.name === 'string' && typeof link.url === 'string'
        })
    })
}

/** Извлекает текстовые правки сотрудника из сохранённого фрагмента карточки. */
export function storedCatalogCopy(value: unknown): MarketOffer['catalog'] {
  const copy = jsonObject(value)
  if (!copy) return undefined
  return {
    ...(typeof copy.brand === 'string' && { brand: copy.brand }),
    ...(typeof copy.benefit === 'string' && { benefit: copy.benefit }),
    ...(typeof copy.condition === 'string' && { condition: copy.condition }),
  }
}

/** Проверяет поля опубликованной карточки, необходимые полнотекстовому индексу. */
export function storedMarketCard(value: unknown): MarketOffer {
  const card = jsonObject(value)
  if (!card || !isStoredOffer(card.offer) || !stringArray(card.addresses)
    || [card.id, card.name, card.erid, card.category, card.group, card.website, card.image, card.logo].some(field => typeof field !== 'string')
    || typeof card.online !== 'boolean'
    || (card.catalog !== undefined && !validStoredCatalog(card.catalog))
    || (card.description !== undefined && typeof card.description !== 'string')
    || (card.source !== undefined && !isMarketSource(card.source))
    || (card.selectionCount !== undefined && typeof card.selectionCount !== 'number')
    || (card.locationPoints !== undefined && !validStoredLocations(card.locationPoints))) {
    throw new Error('В БД сохранена некорректная карточка предложения.')
  }
  return card as MarketOffer
}

/** Проверяет текстовые поля правок опубликованной карточки. */
function validStoredCatalog(value: unknown) {
  const copy = jsonObject(value)
  return copy !== null && [copy.brand, copy.benefit, copy.condition].every(field => field === undefined || typeof field === 'string')
}

/** Проверяет форму сохранённых географических точек. */
function validStoredLocations(value: unknown) {
  return jsonArray(value) && value.every(raw => {
    const point = jsonObject(raw)
    return typeof point?.address === 'string' && typeof point.latitude === 'number' && typeof point.longitude === 'number'
  })
}
