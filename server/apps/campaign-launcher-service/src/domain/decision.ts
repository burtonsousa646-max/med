import { isIP } from 'node:net'
import { DraftError } from './draft.ts'
import type { Decision, DecisionAction, DraftView } from './draft.types.ts'

// ИНН хранится строкой, чтобы сохранить ведущие нули. При отправке допускаем 10 или 12 цифр.
const innPattern = /^(?:\d{10}|\d{12})$/

// Для отправки номер должен быть заполнен целиком по маске +7 (XXX) XXX-XX-XX.
const phonePattern = /^\+7 \(\d{3}\) \d{3}-\d{2}-\d{2}$/

// У контактного адреса должен быть один знак @ и хотя бы две непустые части домена без пробелов.
const emailPattern = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/

// До разбора ссылки требуем явную схему HTTP(S) и адрес сервера без учётных данных.
const httpOriginPattern = /^https?:\/\/[^/\s?#@]+(?:[/?#]|$)/i

// URL.parse может исправить пробелы и обратные слеши. Отклоняем их в исходной строке.
const invalidUrlCharacterPattern = /[\s\\]/

// Проверяем каждую часть домена после преобразования в ASCII. Дефис допустим только внутри.
const domainLabelPattern = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i

/** Передаёт только пути полей и коды нарушений. */
export class FieldErrors extends Error {
  constructor(readonly fields: Record<string, string>) {
    super('Проверьте заполнение кампании')
  }
}

/** Разрешены абсолютные ссылки на домен без учётных данных. */
function validUrl(value: string) {
  const hasHttpOrigin = httpOriginPattern.test(value)
  const hasInvalidCharacters = invalidUrlCharacterPattern.test(value)
  if (!hasHttpOrigin || hasInvalidCharacters) return false
  const url = URL.parse(value)
  return (
    !!url &&
    !url.username &&
    !url.password &&
    !isIP(url.hostname) &&
    url.hostname.includes('.') &&
    url.hostname.split('.').every((label) => domainLabelPattern.test(label))
  )
}

/** Собирает ошибки текущего канала, не меняя сохранённое предложение. */
export function submissionErrors({ business, proposal }: DraftView) {
  const errors: Record<string, string> = {}
  for (const field of ['customerName', 'industry', 'city'] as const)
    if (!business[field]?.trim()) errors['business.' + field] = 'required'
  if (!business.offerAccepted) errors['business.offerAccepted'] = 'required'
  const hasValidInn = innPattern.test(business.inn)
  const hasValidPhone = phonePattern.test(business.phone)
  const hasValidEmail = emailPattern.test(business.email ?? '')

  if (!hasValidInn) errors['business.inn'] = 'invalid'
  if (!hasValidPhone) errors['business.phone'] = 'invalid'
  if (!hasValidEmail) errors['business.email'] = 'invalid'
  if (business.website && !validUrl(business.website)) errors['business.website'] = 'invalid'
  if (proposal.channel === 'online') {
    if (!proposal.activationUrl || !validUrl(proposal.activationUrl))
      errors['proposal.activationUrl'] = 'invalid'
  } else if (proposal.channel === 'offline') {
    if (!business.locations.length) errors['business.locations'] = 'required'
    business.locations.forEach((point, i) => {
      for (const field of ['name', 'address', 'salesPointId'] as const)
        if (!point[field]?.trim())
          errors['business.locations.' + String(i) + '.' + field] = 'required'
    })
  } else errors['proposal.channel'] = 'required'
  return errors
}

/** Отправить повторно после отклонения можно только исправленную версию. */
export function transition(row: DraftView, action: DecisionAction, reason?: string): Decision {
  if (action === 'submit') {
    if (
      row.status !== 'draft' &&
      (row.status !== 'changes_required' || row.rejectedRevision === row.contentRevision)
    )
      throw new DraftError('state')
    return { action, status: 'pending' }
  }
  if (row.status !== 'pending') throw new DraftError('state')
  if (action === 'approve') return { action, status: 'approved' }
  if (!reason?.trim()) throw new FieldErrors({ reason: 'required' })
  return { action, status: 'changes_required', reason: reason.trim() }
}
