import { hasControlCharacters } from './json-data.ts'
import { phoneError } from './campaign-business.ts'

export const registryFields = {
  legalName: 'Полное наименование',
  kpp: 'КПП',
  ogrn: 'ОГРН / ОГРНИП',
  legalAddress: 'Адрес по реестру',
  manager: 'Руководитель по реестру',
  managerRole: 'Должность руководителя',
  okved: 'Основной ОКВЭД',
} as const

export type RegistryDetails = Record<keyof typeof registryFields, string> & {
  taxSystem?:string
  checkedAt: number
  requiresReview: boolean
}

export const partnerFields = {
  legalName: { label: 'Полное наименование', length: 500 },
  kpp: { label: 'КПП', length: 9, digits: true },
  ogrn: { label: 'ОГРН / ОГРНИП', length: 15, digits: true },
  legalAddress: { label: 'Юридический адрес / адрес регистрации', length: 500 },
  contactPhone: { label: 'Контактный телефон организации', length: 40 },
  signer: { label: 'ФИО подписанта', length: 150 },
  signerRole: { label: 'Должность подписанта', length: 150 },
  signerAuthority: { label: 'Основание полномочий (устав, доверенность)', length: 200 },
  bank: { label: 'Банк', length: 150 },
  bik: { label: 'БИК', length: 9, digits: true },
  account: { label: 'Расчётный счёт', length: 20, digits: true },
  correspondentAccount: { label: 'Корреспондентский счёт', length: 20, digits: true },
  taxSystem: { label: 'Система налогообложения', length: 100 },
  postalAddress: { label: 'Почтовый адрес', length: 500 },
  okved: { label: 'ОКВЭД', length: 8 },
  okpo: { label: 'ОКПО', length: 10, digits: true },
  oktmo: { label: 'ОКТМО', length: 11, digits: true },
  vat: { label: 'Статус плательщика НДС и основание освобождения', length: 300 },
} as const

export type PartnerDetails = Partial<Record<keyof typeof partnerFields, string>>
export const partnerFieldKeys = Object.keys(partnerFields) as (keyof PartnerDetails)[]

export function partnerFieldError(key:keyof PartnerDetails, raw:string, inn:string, required=false):string {
  const field=partnerFields[key], text=raw.trim()
  if(key==='kpp' && inn.length===12)return ''
  if(hasControlCharacters(raw))return 'Удалите служебные символы.'
  if(!text)return required?'Заполните поле.':''
  if(key==='okved' && !/^\d{2}(?:\.\d{1,2})?(?:\.\d{1,2})?$/.test(text))return 'Введите код ОКВЭД, например 62.01.'
  if(key==='okpo')return /^\d{8}$|^\d{10}$/.test(text)?'':'Введите 8 или 10 цифр.'
  if(key==='oktmo')return /^\d{8}$|^\d{11}$/.test(text)?'':'Введите 8 или 11 цифр.'
  if('digits' in field){
    const length=key==='ogrn' && inn.length!==12 ? 13 : field.length
    return /^\d+$/.test(text) && text.length===length ? '' : 'Введите '+String(length)+' цифр.'
  }
  if(raw.length>field.length)return 'Сократите до '+String(field.length)+' символов.'
  if(key==='legalName' && text.length<2)return 'Введите хотя бы два символа.'
  if(key==='contactPhone')return phoneError(text)
  return ''
}

export function parsePartnerDetails(value: unknown, inn: string): PartnerDetails | undefined {
  if (value === undefined) return undefined
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid partner details')

  const details: PartnerDetails = {}
  for (const key of partnerFieldKeys) {
    const raw = (value as Record<string, unknown>)[key]
    if (raw === undefined) continue
    if (key === 'kpp' && inn.length === 12) continue
    if (typeof raw !== 'string' || partnerFieldError(key, raw, inn)) throw new Error('Invalid partner field')
    if (raw.trim()) details[key] = raw.trim()
  }
  return Object.keys(details).length ? details : undefined
}

export function providedDetailsRows(inn: string, registry?: RegistryDetails | null, provided?: PartnerDetails): [string, string][] {
  return partnerFieldKeys.filter(key => {
    if (key === 'kpp' && inn.length === 12) return false
    return !Object.hasOwn(registryFields, key) || Boolean(provided?.[key]) || !registry?.[key as keyof typeof registryFields]
  }).map(key => [`Со слов партнёра · ${partnerFields[key].label}`, provided?.[key] || 'Не указано'])
}

export function partnerDetailsRows(inn: string, registry?: RegistryDetails | null, provided?: PartnerDetails): [string, string][] {
  const entrepreneur = inn.length === 12
  return [
    ['Данные DaData', registry
      ? new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Moscow' }).format(registry.checkedAt) + ' МСК'
        + (registry.requiresReview ? ' · требуется проверка' : '')
      : 'Нет снимка реестра. Требуется проверка'],
    ...Object.entries(registryFields).filter(([key]) => !entrepreneur || !['kpp', 'manager', 'managerRole'].includes(key))
      .map(([key, label]): [string, string] => [label, registry?.[key as keyof typeof registryFields] || 'Нет данных']),
    ...providedDetailsRows(inn, registry, provided),
  ]
}
