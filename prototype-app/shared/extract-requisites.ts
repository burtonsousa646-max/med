import { innError, phoneError } from './campaign-business.ts'
import { partnerFields, type PartnerDetails } from './partner-details.ts'

const labels = {
  bankSection: 'банковские реквизиты|реквизиты банка',
  companySection: 'реквизиты (?:организации|компании|юридического лица|получателя)',
  classificationCodes: 'код(?:ы)?(?: по)? (?:ОКВЭД|ОКПО|ОКТМО)',
  bankInn: 'ИНН(?:\\s*/\\s*КПП)? банка',
  bankKpp: 'КПП банка',
  bankAddress: '(?:юридический )?адрес банка',
  innKpp: 'ИНН\\s*/\\s*КПП',
  inn: 'идентификационный номер(?: налогоплательщика)? \\(ИНН\\)|ИНН(?: организации| компании| получателя)?',
  kpp: 'КПП(?: организации| компании| получателя)?',
  ogrn: 'ОГРН\\s*/\\s*ОГРНИП|ОГРНИП|ОГРН',
  bank: '(?:полное )?наименование банка|название банка|банк(?: получателя)?',
  legalName: 'полное (?:фирменное )?наименование(?: организации| компании| юридического лица)?|наименование (?:организации|компании|юридического лица|получателя)|наименование',
  legalAddress: 'юридический адрес(?:\\s*/\\s*адрес регистрации)?|юр\\.? адрес|адрес регистрации|место нахождения',
  contactPhone: 'контактный телефон(?: организации| компании)?|телефон (?:организации|компании)',
  signer: 'Ф\\.?И\\.?О\\.? (?:подписанта|руководителя)|руководитель|генеральный директор|директор',
  signerRole: 'должность (?:подписанта|руководителя)',
  signerAuthority: 'основание полномочий(?:\\s*\\(устав, доверенность\\))?|действует на основании',
  bik: 'банковский идентификационный(?: код)? \\(БИК\\)|БИК(?: банка)?',
  account: 'номер расч[её]тного сч[её]та|(?:расч[её]тный|расч\\.) сч[её]т|р[ \\t]*[/.][ \\t]*с\\.?',
  correspondentAccount: 'номер корреспондентского сч[её]та|корреспондентский сч[её]т|корр\\.? сч[её]т|к[ \\t]*[/.][ \\t]*с\\.?',
  taxSystem: 'система налогообложения|налоговый режим|налогообложение',
} as const

type Label = keyof typeof labels
type Field = keyof PartnerDetails | 'inn'

const numericLengths = {
  inn: [10, 12], kpp: [9], ogrn: [13, 15], bik: [9], account: [20], correspondentAccount: [20],
} as const

const labelPattern = new RegExp(Object.entries(labels).map(([key, words]) => {
  const label = words.replaceAll(' ', '\\s+')
  const inline = key in numericLengths || ['innKpp', 'bankInn', 'bankKpp'].includes(key)
  const boundary = inline ? '(?:^|(?<=[\\s|;,/]))' : '(?:^|(?<=[|;\\t]| {2}))'
  return boundary + '[ \\t]*(?<' + key + '>' + label + ')(?![а-яёa-z])'
}).join('|'), 'gimu')

function numericCell(cell: string) {
  return /^[\d \t]+$/u.test(cell) ? cell.replace(/[ \t]/g, '') : ''
}

export function extractRequisites(text: string) {
  const normalized = text.replace(/[\u00a0\u2007\u202f]/g, ' ').replace(/\r\n?|\f/g, '\n')
    .replace(/[ \t]{3,}/g, '  ')
    // OCR may recognise the two Cyrillic Н characters as Latin H.
    .replace(/(?<![\p{L}\p{N}])(?:И[НH]{2}|INN)(?!\p{L})/giu, 'ИНН')
  const matches = [...normalized.matchAll(labelPattern)]
  const values = new Map<Field, Set<string>>()
  const bankSections: [start: number, end: number][] = []
  let bankHolderSection = false
  let bankStart: number | undefined

  function add(field: Field, value: string) {
    if (!values.has(field)) values.set(field, new Set())
    values.get(field)!.add(value)
  }

  for (const [index, match] of matches.entries()) {
    const key = Object.keys(match.groups!).find(key => match.groups![key] !== undefined) as Label
    if (key === 'classificationCodes' && !bankHolderSection) continue
    if (key === 'bankSection' || key === 'companySection' || key === 'classificationCodes') {
      if (bankStart !== undefined) bankSections.push([bankStart, match.index])
      // A partner card can place the account holder before its servicing bank in one section.
      bankHolderSection = /^банковские\s+реквизиты$/iu.test(match[0].trim()) && values.has('legalName') &&
        !!matches[index + 1]?.groups?.inn && !!matches[index + 2]?.groups?.kpp &&
        !!matches[index + 3]?.groups?.account && !!matches[index + 4]?.groups?.bank
      bankStart = key === 'bankSection' && !bankHolderSection ? match.index : undefined
      continue
    }
    if (key === 'bank' && bankStart === undefined && bankHolderSection) bankStart = match.index
    if (key === 'bankInn' || key === 'bankKpp' || key === 'bankAddress') continue
    if (bankStart !== undefined && ['inn', 'kpp', 'innKpp', 'legalName', 'legalAddress', 'ogrn'].includes(key) && !/(?:организации|компании|получателя|юридического лица)$/iu.test(match[0])) continue
    const raw = normalized.slice(match.index + match[0].length, matches[index + 1]?.index)
      .replace(/^[\s:№=|–—-]+/, '').trimEnd()
    const [line = '', secondLine = ''] = raw.split('\n', 2)

    if (key === 'innKpp') {
      const [first = '', second = ''] = raw.split(/[/|;,\n]/u, 2)
      const cells = [first, second].map(numericCell)
      const groups = first.trim().split(/[ \t]+/u)
      let [inn, kpp] = cells
      if (inn.length === 19 || inn.length === 21) {
        const kppIndex = groups.findIndex((_, index) => groups.slice(index).join('').length === 9)
        if (kppIndex > 0) {
          kpp = inn.slice(-9)
          inn = inn.slice(0, -9)
        }
      }
      if (!innError(inn)) {
        add('inn', inn)
        if (kpp.length === 9) add('kpp', kpp)
      }
    } else if (Object.hasOwn(numericLengths, key)) {
      const lengths: readonly number[] = numericLengths[key as keyof typeof numericLengths]
      const digits = numericCell(line.split(/[|;,]/u, 1)[0])
      const continuation = numericCell(secondLine.replace(/^[ \t|]+/, '').split(/[|;,]/u, 1)[0])
      const joined = digits + continuation
      const value = lengths.includes(digits.length) ? digits : joined
      if (digits && lengths.includes(value.length) && (key !== 'inn' || !innError(value))) add(key as Field, value)
    } else {
      const value = line.replace(/[ \t|;,]+$/, '').replace(/[ \t]+/g, ' ').trim()
      if (key === 'contactPhone' && (bankStart !== undefined || phoneError(value))) continue
      if (value.length >= 2) add(key as Field, value.slice(0, partnerFields[key as keyof PartnerDetails].length))
    }
  }

  const inns = values.get('inn')
  if (inns && inns.size > 1) return { inn: '', details: {} }
  const inn = inns?.values().next().value ?? ''
  const details: PartnerDetails = {}
  for (const key of Object.keys(partnerFields) as (keyof PartnerDetails)[]) {
    const options = values.get(key)
    if (options?.size !== 1) continue
    const value = options.values().next().value!
    if (inn.length === 12 && key === 'kpp') continue
    if (inn && key === 'ogrn' && value.length !== (inn.length === 10 ? 13 : 15)) continue
    details[key] = value
  }

  if (!values.has('legalName')) {
    if (bankStart !== undefined) bankSections.push([bankStart, normalized.length])
    const banks = [...(values.get('bank') ?? [])].map(bank => bank.toLowerCase())
    const names = new Set<string>()
    for (const match of normalized.matchAll(/^[ \t]*(?:ООО|ПАО|АО|ИП|НКО|АНО|ОАО|ЗАО|Общество с ограниченной ответственностью)[ \t]+[^\n|]+/gimu)) {
      if (bankSections.some(([start, end]) => match.index >= start && match.index < end)) continue
      const nextLabel = matches.find(label => label.index > match.index && label.index < match.index + match[0].length)
      const name = normalized.slice(match.index, nextLabel?.index ?? match.index + match[0].length)
        .trim().replace(/[ \t]+/g, ' ')
      if (!banks.includes(name.toLowerCase())) names.add(name)
    }
    if (names.size === 1) details.legalName = names.values().next().value!.slice(0, partnerFields.legalName.length)
  }
  return { inn, details }
}
