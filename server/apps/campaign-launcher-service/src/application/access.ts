import { DraftError, uuid } from '../domain'
import type { Partners, Position } from './ports/drafts.ts'
import type { Principal } from './drafts.types.ts'

/** Отсекает гостя до обращения к Partners, не доверяет организации из запроса. */
export async function authorize(
  partners: Pick<Partners, 'current'>,
  principal: Principal | undefined,
  action: 'create' | 'read' | 'edit' | 'delete' | 'submit' | 'approve',
) {
  if (!principal?.userId) throw new DraftError('unauthenticated')
  const actor = await partners.current(uuid(principal.userId))
  if (principal.companyId && uuid(principal.companyId) !== actor.organizationId)
    throw new DraftError('missing')
  if (
    !actor.permissions.includes('my-campaigns.access') ||
    !actor.permissions.includes('campaigns.' + action)
  )
    throw new DraftError('forbidden')
  return actor
}

/** Кодирует пару значений, не привязывая следующую страницу к существованию строки. */
export function cursor(position: Position) {
  return Buffer.from(position.updatedAt.toISOString() + '|' + position.id).toString('base64url')
}

/** Принимает только каноническую позицию. Область доступа вычисляется независимо от курсора. */
export function position(value: string): Position {
  if (value.length !== 82) throw new DraftError('invalid')
  const [time, id] = Buffer.from(value, 'base64url').toString().split('|')
  const result = { updatedAt: new Date(time ?? ''), id: uuid(id) }
  if (!Number.isFinite(result.updatedAt.getTime()) || cursor(result) !== value)
    throw new DraftError('invalid')
  return result
}
