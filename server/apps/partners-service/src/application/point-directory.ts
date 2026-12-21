import { createHash, randomUUIDv7 } from 'node:crypto'
import { checkedId, pointText, ProfileError } from '../domain'
import type {
  PointDirectoryRepository,
  PointInput,
  PointList,
} from './point-directory.repository.ts'

/** Привязывает границу страницы к источнику списка и организации. */
function cursor(mode: PointList, organizationId: string, id: string) {
  return Buffer.from(['v1', mode, organizationId, id].join('|')).toString('base64url')
}

/** Сравнение с канонической записью исключает чужой контекст и лишние символы. */
function boundary(value: string | undefined, mode: PointList, organizationId: string) {
  if (value === undefined) return undefined
  const id = checkedId(Buffer.from(value, 'base64url').toString('utf8').split('|')[3] ?? '')
  if (cursor(mode, organizationId, id) !== value) throw new ProfileError('invalid_input')
  return id
}

/** Фиксирует порядок полей и убирает различия в регистре UUID и краевых пробелах. */
function normalize(input: PointInput) {
  return {
    actorUserId: checkedId(input.actorUserId),
    idempotencyKey: checkedId(input.idempotencyKey),
    name: pointText(input.name),
    address: pointText(input.address),
  }
}

/** Сравнивает повтор по всем нормализованным полям операции. */
function fingerprint(command: PointInput) {
  return createHash('sha256').update(JSON.stringify(command)).digest('hex')
}

/** Управляет справочником организации независимо от служебных запросов Offers и Launcher. */
export class PointDirectory {
  /** Получает порт чтения и изменения точек своей организации. */
  constructor(private readonly repository: PointDirectoryRepository) {}

  /** Формирует курсор только при наличии следующей страницы. */
  async list(
    mode: PointList,
    request: { actorUserId: string; limit: number; cursor?: string | undefined },
  ) {
    const { limit } = request
    if (!Number.isInteger(limit) || limit < 1 || limit > 100)
      throw new ProfileError('invalid_input')
    const { organizationId, points } = await this.repository.list(
      checkedId(request.actorUserId),
      mode,
      (organization) => boundary(request.cursor, mode, organization),
      limit + 1,
    )
    const items = points.slice(0, limit)
    const last = items.at(-1)
    if (last && points.length > limit)
      return { items, nextCursor: cursor(mode, organizationId, last.salesPointId) }
    return { items }
  }

  /** Генерирует ID независимо от адреса. При повторе возвращается исходная квитанция. */
  async create(input: PointInput) {
    const data = { operation: 'create' as const, ...normalize(input) }
    return this.repository.save({
      ...data,
      requestHash: fingerprint(data),
      salesPointId: randomUUIDv7(),
    })
  }

  /** Отсутствие признака активности не равнозначно явному отключению. */
  async update(
    input: PointInput & {
      salesPointId: string
      expectedRevision: number
      isActive?: boolean | undefined
    },
  ) {
    const { expectedRevision, isActive } = input
    if (
      typeof isActive !== 'boolean' ||
      !Number.isInteger(expectedRevision) ||
      expectedRevision < 1 ||
      expectedRevision > 0xffffffff
    )
      throw new ProfileError('invalid_input')
    const data = {
      operation: 'update' as const,
      ...normalize(input),
      salesPointId: checkedId(input.salesPointId),
      expectedRevision,
      isActive,
    }
    return this.repository.save({ ...data, requestHash: fingerprint(data) })
  }
}
