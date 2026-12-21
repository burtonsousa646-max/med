import { hasControlCharacters } from './json-data.ts'
import { matchesRasterType } from './offer-assets.ts'
import { audienceGroups } from './campaign-draft.ts'
import { normalizeBusinessWebsite } from './campaign-business.ts'
import type { Tone } from './campaign-offer.ts'
import type { SiteCompany } from './site-company.ts'
import { matchingOfferLocationPoints, normalizeOfferAddress, validOfferLocationPoints, type OfferLocationPoint } from './offer-location.ts'

export type Profile = { inn: string; company: string; addr: string; suggestedBrand?:string; category?:string; website?: string }
export type MvpSession = { hasDrafts?:boolean; role?: 'staff' | 'admin' | import('./sales.ts').SalesRole; email: string; profile: Profile | null }
export type PromoPhoto = { name: string; src: string; variant?: number }
export type PromoLogo = PromoPhoto & {website?:string}
export const maxOfferTermsLength = 6000
export const validPromoTerms = (terms:unknown) => terms === undefined || typeof terms === 'string' && terms.length <= maxOfferTermsLength
export type Promo = MvpTargeting & SiteCompany & { code: string; off: string; cond: string; terms?: string; redeemAt?:string; site: string; till: string; fee?: string; check?: string; via?: string; design?: string; photo?: PromoPhoto; logo?:PromoLogo; usePhoto?: boolean }
export type PartnerCampaignStatus = import('../src/api.gen.ts').components['schemas']['PartnerCampaignStatus']
export type Receipt = { approved?:boolean; paid?:boolean; marketCopy?:import('./market.ts').MarketCardCopy; contract?:import('./campaign-contract.ts').ContractRecord|null; status: PartnerCampaignStatus; publicId: string | null; id: string; profile: Profile; promo: Promo; submittedAt: number }
export type ReceiptSummary = { status: PartnerCampaignStatus; id: string; code: string; company: string; submittedAt: number }
export const VIA = ['файл раз в неделю', 'постбэк', 'коннектор 1С']

export const designs: { file: string; label: string; tone: Tone }[] = [
  { file: 'coffee-ivory.png', label: 'Светлый', tone: 'violet' },
  { file: 'coffee-teal.png', label: 'Бирюзовый', tone: 'teal' },
  { file: 'coffee-takeaway.png', label: 'Кофе с собой', tone: 'dark' },
]
export type MvpTargeting = {
  addresses?: string[]; locationPoints?: OfferLocationPoint[]; online?: boolean; mode?: 'auto' | 'manual'; area?: string; city?: string
  gender?: string; age?: string; income?: string; moment?: string; wishes?: string
}
export const [geo, gender, age, income, moment] = audienceGroups
export const whenLabel = (value: string) => ['в любой момент', 'после переезда', 'в день зарплаты'][moment.choices.indexOf(value)] ?? value
export const filters = [
  { key: 'gender', group: gender }, { key: 'age', group: age }, { key: 'income', group: income },
  { key: 'moment', group: moment },
] as const

// Черновики старого редактора могли содержать отдельные фильтры без явного режима.
export const modeOf = (t: MvpTargeting) => t.mode ??
  (t.area || t.city?.trim() || t.wishes?.trim() || filters.some(({key})=>t[key]) ? 'manual' : 'auto')
export const areaOf = (t: MvpTargeting) => {
  const fallback = t.online ? geo.choices[2] : geo.choices[0]
  if (modeOf(t)==='auto') return fallback
  if (t.area===undefined && t.city?.trim()) return geo.choices[1]
  return t.online && t.area===geo.choices[0] ? fallback : t.area ?? fallback
}

export function invalidAudienceFields(t:Omit<MvpTargeting,'mode'> & {mode?:unknown}) {
  const invalid:(keyof MvpTargeting)[]=[]
  if (t.mode!==undefined && t.mode!=='auto' && t.mode!=='manual') invalid.push('mode')
  if (t.area!==undefined && !geo.choices.includes(t.area)) invalid.push('area')
  for (const {key,group} of filters) {
    if (t[key]!==undefined && !group.choices.includes(t[key])) invalid.push(key)
  }
  for (const key of ['city','wishes'] as const) {
    if (t[key]!==undefined && typeof t[key]!=='string') invalid.push(key)
  }
  return invalid
}

export const audienceLimits = {city:80, wishes:400} as const
function cityError(value:string) {
  const city=value.trim()
  if (!city) return 'Укажите город показа'
  if (city.length>audienceLimits.city) return 'Сократите название города до 80 символов'
  if (!/^\p{L}[\p{L}\p{M}\p{N} .’'()‐‑–-]*$/u.test(city) || !/\p{L}.*\p{L}/u.test(city))
    return 'Введите название города, например Самара'
  return ''
}

export function addressError(addresses: string[], index: number) {
  const address = normalizeOfferAddress(addresses[index])
  if (!address) return index === 0 && !addresses.some(a => a.trim()) ? 'Введите адрес или выберите «Только онлайн»' : ''
  // Для объектов без номера дома допустимы, например, «б/н» и названия торговых центров.
  const namedPlace = /(?:^|[\s,])(?:б\s*\/\s*н|без номера|тц|трц|трк|вокзал|аэропорт|рынок|стадион|парк|метро|торговый центр)(?:$|[\s,.«"])/u.test(address)
  if (address.length < 5 || address.length > 200 || !/\p{L}.*\p{L}/u.test(address)
    || (!/\d/.test(address) && !(namedPlace && /\p{L}[\s,]+.*\p{L}/u.test(address))))
    return 'Укажите город, улицу и дом'
  return addresses.some((other, i) => i < index && normalizeOfferAddress(other) === address) ? 'Эта точка уже добавлена' : ''
}
export function targetingErrors(t: MvpTargeting) {
  const addresses = t.addresses?.length ? t.addresses : ['']
  return {
    addresses: !t.online && addresses.some((_, i) => addressError(addresses, i)) ? 'Проверьте адреса точек' : '',
    city: areaOf(t)===geo.choices[1] ? cityError(t.city ?? '') : '',
    wishes: modeOf(t)==='manual' && (t.wishes ?? '').trim().length>audienceLimits.wishes ? 'Сократите пожелания до 400 символов' : '',
  }
}
export function submittedTargeting(t: MvpTargeting): MvpTargeting {
  const mode = modeOf(t), area = areaOf(t)
  return {
    mode, area, city: area === geo.choices[1] ? t.city?.trim() : undefined,
    online: !!t.online, addresses: t.online ? [] : t.addresses?.map(address => address.trim()).filter(Boolean),
    ...(t.locationPoints !== undefined && { locationPoints:matchingOfferLocationPoints(t.online ? [] : t.addresses,t.locationPoints) }),
    gender: mode === 'manual' ? t.gender : undefined, age: mode === 'manual' ? t.age : undefined,
    income: mode === 'manual' ? t.income : undefined, moment: mode === 'manual' ? t.moment : undefined,
    wishes: mode === 'manual' ? t.wishes?.trim() : undefined,
  }
}
export function audiencePlace(t: MvpTargeting) {
  const area = areaOf(t)
  return area === geo.choices[1] ? t.city?.trim() || area : area === geo.choices[0] ? 'рядом с точками' : area
}
export function audienceText(t: MvpTargeting) {
  const place = audiencePlace(t)
  if (modeOf(t) === 'auto') return 'Автоматически · ' + place + ' · широкая аудитория · в любой момент'
  const portrait = filters.slice(0, 3).filter(({key, group}) => t[key] && t[key] !== group.choices[0])
    .map(({key, group}) => group.title + ' — ' + (t[key] ?? ''))
  return [place, ...portrait, whenLabel(t.moment ?? moment.choices[0])].filter(Boolean).join(' · ')
}

const moscowDay = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Moscow', year:'numeric', month:'2-digit', day:'2-digit'})
export const promoDay = (days = 0) => moscowDay.format(Date.now() + days * 86_400_000)

export function validCalendarDate(day:string) {
  const date=new Date(day)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===day
}

export function offerForCustomer(p:Promo, orderSite?:string, suggestedBrand?:string):Promo {
  const site=p.online ? orderSite??p.site : p.site
  return {...p,site,brandName:p.brandName??suggestedBrand,redeemAt:p.online && !site.trim() ? p.redeemAt?.trim() : undefined}
}

export function offerDetails(p:Pick<Promo,'terms'|'redeemAt'>) {
  return [p.redeemAt?.trim(),p.terms?.trim()].filter(Boolean).join('\n')
}

export const promoErrors = (p: Promo, orderSite?:string) => ({
  site: !p.site.trim() || normalizeBusinessWebsite(p.site) ? '' : 'Проверьте адрес сайта. Например, example.ru',
  cond: !p.cond.trim() ? 'Укажите, на какой товар или услугу действует скидка' : p.cond.length <= 60 ? '' : 'Сократите заголовок до 60 символов',
  code: !p.code ? 'Введите промокод' : /^[A-ZА-ЯЁ0-9]{4,20}$/.test(p.code) ? '' : 'Введите от 4 до 20 букв или цифр без пробелов',
  off: !p.off ? 'Введите размер скидки' : /^(?:[1-9]|[1-8]\d|90)$/.test(p.off) ? '' : 'Укажите целое число от 1 до 90',
  till: !p.till ? 'Укажите срок действия акции' : /^\d{4}-\d{2}-\d{2}$/.test(p.till) && p.till > promoDay() && validCalendarDate(p.till) ? '' : 'Выберите дату позже сегодняшней',
  fee: p.fee === undefined || typeof p.fee === 'string' && /^\d{1,2}$/.test(p.fee) && +p.fee >= 3 && +p.fee <= 50 ? '' : 'от 3 до 50 %',
  check: p.check === undefined || typeof p.check === 'string' && /^\d{1,7}$/.test(p.check) && +p.check > 0 ? '' : 'сумма в рублях',
  orderSite: p.online && orderSite?.trim() && !normalizeBusinessWebsite(orderSite) ? 'Проверьте ссылку для заказа. Например, shop.ru/cart' : '',
  redeemAt: p.online && !(orderSite??p.site).trim() && !p.redeemAt?.trim() ? 'Укажите, где ввести промокод, или добавьте ссылку для заказа' : '',
  ...targetingErrors(p),
})

export function validPromo(value: unknown): value is Promo {
  if (!value || typeof value !== 'object') return false
  const p = value as Promo
  return [p.code, p.off, p.cond, p.site, p.till].every(v => typeof v === 'string')
    && validPromoTerms(p.terms) && validPromoTerms(p.redeemAt)
    && validPromoCompany(p)
    && validPromoImages(p)
    && (p.via === undefined || VIA.includes(p.via)) && (p.design === 'plain' || designs.some(d => d.file === p.design))
    && typeof p.online === 'boolean' && p.mode!==undefined && p.area!==undefined && !invalidAudienceFields(p).length
    && Array.isArray(p.addresses) && p.addresses.length <= 10 && p.addresses.every(a => typeof a === 'string' && a.length <= 200 && (p.online || !!a.trim()))
    && validOfferLocationPoints(p.addresses,p.locationPoints,p.online)
    && p.area===areaOf(p)
    && (p.city?.length ?? 0)<=audienceLimits.city && (p.wishes?.length ?? 0)<=audienceLimits.wishes
    && Object.values(promoErrors(p)).every(message => !message)
}

export function validPromoCompany(p: SiteCompany) {
  return (p.brandName === undefined || typeof p.brandName === 'string' && p.brandName.length <= 80)
    && (p.activity === undefined || typeof p.activity === 'string' && p.activity.length <= 100)
}

export const maxImageSource = {photo:550_000,logo:80_000} as const

// После сжатия в браузере размер в пикселях может быть меньше минимального размера исходника.
export function validPromoImage(image:PromoPhoto|null|undefined, kind:'photo'|'logo') {
  if (image===undefined) return true
  if (!image || typeof image.name!=='string' || !image.name.trim() || image.name.length>255 || hasControlCharacters(image.name)
    || typeof image.src!=='string' || image.src.length>maxImageSource[kind]
    || image.variant!==undefined && (!Number.isSafeInteger(image.variant) || image.variant<0 || image.variant>=1_000_000)) return false
  const match=/^data:(image\/(?:webp|png));base64,([a-z0-9+/]+={0,2})$/i.exec(image.src)
  if (!match || match[2].length%4!==0) return false
  const bytes=atob(match[2])
  const header=Uint8Array.from(bytes.slice(0,24), c=>c.charCodeAt(0))
  if (bytes.length<24 || !matchesRasterType(match[1].toLowerCase(),header)) return false
  return match[1].toLowerCase()==='image/png'
    ? bytes.slice(12,16)==='IHDR' && bytes.slice(-8,-4)==='IEND'
    : new DataView(header.buffer).getUint32(4,true)+8===bytes.length && /^VP8[ LX]/.test(bytes.slice(12,16))
}

export function validPromoImages(p:Pick<Promo,'usePhoto'|'photo'|'logo'>) {
  return (p.usePhoto===undefined || typeof p.usePhoto==='boolean')
    && validPromoImage(p.photo,'photo') && validPromoImage(p.logo,'logo')
    && (p.logo?.website===undefined || typeof p.logo.website==='string' && !!normalizeBusinessWebsite(p.logo.website))
}
