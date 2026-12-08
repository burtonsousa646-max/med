import { audienceGroups } from './campaign-draft.ts'
import { normalizeBusinessWebsite } from './campaign-business.ts'
import type { Tone } from './campaign-offer.ts'
import type { SiteCompany } from './site-company.ts'
import { matchingOfferLocationPoints, normalizeOfferAddress, validOfferLocationPoints, type OfferLocationPoint } from './offer-location.ts'

export type Profile = { inn: string; company: string; addr: string; category?:string; website?: string }
export type MvpSession = { hasDrafts?:boolean; role?: 'staff' | 'admin'; email: string; profile: Profile | null }
export type PromoPhoto = { name: string; src: string; variant?: number; mobileCreative?: boolean }
export type PromoLogo = PromoPhoto & {website?:string}
export type Promo = MvpTargeting & SiteCompany & { code: string; off: string; cond: string; site: string; till: string; fee?: string; check?: string; via?: string; design?: string; photo?: PromoPhoto; logo?:PromoLogo; usePhoto?: boolean; creativeLogo?:boolean; brandLogoOmitted?:boolean; creativeFormat?:'mobile-promo' }
export type PartnerCampaignStatus = import('../src/api.gen.ts').components['schemas']['PartnerCampaignStatus']
export type Receipt = { marketCopy?:import('./market.ts').MarketCardCopy; contract?:import('./campaign-contract.ts').ContractRecord|null; status: PartnerCampaignStatus; publicId: string | null; id: string; profile: Profile; promo: Promo; submittedAt: number }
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

// Drafts from the first combined form already contain the partner's manual choices.
export const modeOf = (t: MvpTargeting) => t.mode ?? (t.area || t.moment ? 'manual' : 'auto')
export const areaOf = (t: MvpTargeting) => {
  const area = modeOf(t) === 'manual' ? t.area ?? geo.choices[0] : geo.choices[0]
  return t.online && area === geo.choices[0] ? geo.choices[2] : area
}
export function addressError(addresses: string[], index: number) {
  const address = normalizeOfferAddress(addresses[index])
  if (address.length < 5) return 'Укажите город, улицу и дом'
  return addresses.some((other, i) => i !== index && normalizeOfferAddress(other) === address) ? 'Эта точка уже добавлена' : ''
}
export function targetingErrors(t: MvpTargeting) {
  const addresses = t.addresses?.length ? t.addresses : ['']
  return {
    addresses: !t.online && addresses.some((_, i) => addressError(addresses, i)) ? 'Проверьте адреса точек' : '',
    city: areaOf(t) === geo.choices[1] && (t.city ?? '').trim().length < 2 ? 'Укажите город показа' : '',
  }
}
export function submittedTargeting(t: MvpTargeting): MvpTargeting {
  const mode = modeOf(t), area = areaOf(t)
  return {
    mode, area, city: area === geo.choices[1] ? t.city?.trim() : undefined,
    online: !!t.online, addresses: t.online ? [] : t.addresses?.map(address => address.trim()),
    ...(t.locationPoints !== undefined && { locationPoints:matchingOfferLocationPoints(t.online ? [] : t.addresses,t.locationPoints) }),
    gender: mode === 'manual' ? t.gender : undefined, age: mode === 'manual' ? t.age : undefined,
    income: mode === 'manual' ? t.income : undefined, moment: mode === 'manual' ? t.moment : undefined,
    wishes: mode === 'manual' ? t.wishes?.trim() : undefined,
  }
}
export function audienceText(t: MvpTargeting) {
  const area = areaOf(t)
  const place = area === geo.choices[1] ? t.city?.trim() || area : area === geo.choices[0] ? 'рядом с точками' : area
  if (modeOf(t) === 'auto') return 'Автоматически · ' + place + ' · широкая аудитория · в любой момент'
  const portrait = filters.slice(0, 3).filter(({key, group}) => t[key] && t[key] !== group.choices[0])
    .map(({key, group}) => group.title + ' — ' + t[key])
  return [place, ...portrait, whenLabel(t.moment ?? moment.choices[0]), t.wishes?.trim()].filter(Boolean).join(' · ')
}

const moscowDay = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Moscow', year:'numeric', month:'2-digit', day:'2-digit'})
export const promoDay = (days = 0) => moscowDay.format(Date.now() + days * 86_400_000)

export const promoErrors = (p: Promo) => ({
  code: /^[A-ZА-ЯЁ0-9]{4,20}$/.test(p.code) ? '' : 'от 4 до 20 букв и цифр, без пробелов',
  off: /^\d{1,2}$/.test(p.off) && +p.off >= 1 && +p.off <= 90 ? '' : 'от 1 до 90 %',
  cond: p.cond.length <= 60 ? '' : 'до 60 символов',
  site: !p.site.trim() || normalizeBusinessWebsite(p.site) ? '' : 'проверьте адрес сайта',
  till: /^\d{4}-\d{2}-\d{2}$/.test(p.till) && p.till > promoDay() && new Date(p.till).toJSON()?.slice(0, 10) === p.till ? '' : 'дата в будущем',
  fee: p.fee === undefined || typeof p.fee === 'string' && /^\d{1,2}$/.test(p.fee) && +p.fee >= 3 && +p.fee <= 50 ? '' : 'от 3 до 50 %',
  check: p.check === undefined || typeof p.check === 'string' && /^\d{1,7}$/.test(p.check) && +p.check > 0 ? '' : 'сумма в рублях',
  ...targetingErrors(p),
})

export function validPromo(value: unknown): value is Promo {
  if (!value || typeof value !== 'object') return false
  const p = value as Promo
  return [p.code, p.off, p.cond, p.site, p.till].every(v => typeof v === 'string')
    && validPromoCompany(p)
    && validPromoLogo(p.logo)
    && (p.creativeFormat===undefined || p.creativeFormat==='mobile-promo')
    && (p.via === undefined || VIA.includes(p.via)) && (p.design === 'plain' || designs.some(d => d.file === p.design))
    && typeof p.online === 'boolean' && ['auto', 'manual'].includes(p.mode ?? '')
    && Array.isArray(p.addresses) && p.addresses.length <= 10 && p.addresses.every(a => typeof a === 'string' && a.length <= 200)
    && validOfferLocationPoints(p.addresses,p.locationPoints,p.online)
    && geo.choices.includes(p.area ?? '') && (!p.online || p.area !== geo.choices[0])
    && (p.city === undefined || (typeof p.city === 'string' && p.city.length <= 80))
    && (p.wishes === undefined || (typeof p.wishes === 'string' && p.wishes.length <= 400))
    && filters.every(({key, group}) => p[key] === undefined || group.choices.includes(p[key]!))
    && Object.values(promoErrors(p)).every(message => !message)
}

export function validPromoCompany(p: SiteCompany) {
  return (p.brandName === undefined || typeof p.brandName === 'string' && p.brandName.length <= 80)
    && (p.activity === undefined || typeof p.activity === 'string' && p.activity.length <= 100)
}

export function normalizeBrandName(value: string | undefined) {
  return value?.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase() ?? ''
}

export function uploadedBrandLogo(logo: PromoLogo | undefined): PromoLogo | null {
  if (!logo || !validPromoLogo(logo) || logo.website || ['Логотип с сайта', 'Иконка сайта'].includes(logo.name)) return null
  return {name:logo.name,src:logo.src}
}

export function validPromoLogo(logo:PromoLogo|undefined) {
  return logo===undefined || !!logo && typeof logo.name==='string' && logo.name.length>0 && logo.name.length<=255
    && typeof logo.src==='string' && logo.src.length<=80_000 && /^data:image\/(?:webp|png);base64,[a-z0-9+/]+=*$/i.test(logo.src)
    && (logo.website===undefined || typeof logo.website==='string' && !!normalizeBusinessWebsite(logo.website))
}
