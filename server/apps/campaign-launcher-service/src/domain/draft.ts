import type { Actor, Content, LockedField } from './draft.types.ts'

/** Причины отказа без содержимого кампании и персональных данных. */
export class DraftError extends Error {
  /** Машинный код для единого преобразования на границе транспорта. */
  constructor(
    readonly reason:
      | 'invalid'
      | 'unauthenticated'
      | 'forbidden'
      | 'missing'
      | 'invitation_required'
      | 'conflict'
      | 'locked'
      | 'empty'
      | 'state',
  ) {
    super(reason)
  }
}

/** Нормализует идентификатор до сравнения и вычисления отпечатка команды. */
export function uuid(value?: string) {
  if (!value || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value))
    throw new DraftError('invalid')
  return value.toLowerCase()
}

/** Отклоняет несуществующие календарные даты до преобразования в PostgreSQL DATE. */
function checkDate(value?: string) {
  if (value === undefined) return
  const date = new Date(value)
  if (
    !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  )
    throw new DraftError('invalid')
}

/** Проверяет формат сохраняемого снимка. Полнота потребуется при отправке. */
export function normalize(content: Content): Content {
  const { business, proposal } = content
  checkDate(proposal.startsOn)
  checkDate(proposal.endsOn)
  if (proposal.channel !== undefined && !['online', 'offline'].includes(proposal.channel))
    throw new DraftError('invalid')
  const ids = new Set<string>()
  const locations = business.locations.map(({ name, address, salesPointId }) => {
    if (salesPointId === undefined) return { name, address }
    const id = uuid(salesPointId)
    if (ids.has(id)) throw new DraftError('invalid')
    ids.add(id)
    return { name, address, salesPointId: id }
  })
  return { business: { ...business, locations }, proposal }
}

/** Сохраняет значения доверенного источника при пропуске поля и запрещает подмену. */
export function applyLocks(
  content: Content,
  source: Partial<Record<LockedField, string | undefined>>,
  fields: LockedField[],
): Content {
  const business = { ...content.business }
  for (const key of fields) {
    const value = source[key]
    if (!value) throw new DraftError('locked')
    if (business[key] && business[key] !== value) throw new DraftError('locked')
    business[key] = value
  }
  return { ...content, business }
}

/** Автоподстановка сама по себе не является первым изменением. */
export function initialContent(content: Content, actor: Actor) {
  const lockedFields = Object.keys(actor.profile) as LockedField[]
  const result = applyLocks(content, actor.profile, lockedFields)
  const changed = (value: unknown) =>
    Array.isArray(value) ? value.length > 0 : value !== undefined && value !== ''
  if (
    !Object.values(result.proposal).some(changed) &&
    !Object.entries(result.business).some(
      ([key, value]) => !Object.hasOwn(actor.profile, key) && changed(value),
    )
  )
    throw new DraftError('empty')
  return { ...result, lockedFields }
}
