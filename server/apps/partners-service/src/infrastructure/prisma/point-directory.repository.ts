import type { PointDirectoryRepository, PointCommand, PointList } from '../../application'
import { nextPointRevision, ProfileError } from '../../domain'
import type { PartnersDatabase } from './database.ts'
import { Prisma, type SalesPoint } from './generated/client.ts'

type Transaction = Prisma.TransactionClient

/** Блокировка профиля при записи сериализует повторы одного инициатора до чтения квитанции. */
async function authorize(tx: Transaction, actorUserId: string, action: PointList | 'manage') {
  const lock = action === 'manage' ? Prisma.sql`FOR UPDATE` : Prisma.sql`FOR SHARE`
  const [profile] = await tx.$queryRaw<{ organizationId: string | null; role: string }[]>`
   SELECT organization_id AS "organizationId", role_code AS role
   FROM user_profiles WHERE id=${actorUserId}::uuid ${lock}`
  if (!profile?.organizationId || !['partner-manager', 'partner-employee'].includes(profile.role))
    throw new ProfileError('forbidden')
  if (action === 'manage' && profile.role !== 'partner-manager') throw new ProfileError('forbidden')

  // Назначения удерживаются до завершения транзакции, включая возврат сохранённого ответа.
  const required = {
    org: ['organization.access'],
    manage: ['organization.access', 'organization.points.manage'],
    campaign: ['my-campaigns.access', 'campaigns.edit'],
  }[action]
  const permissions = await tx.$queryRaw<{ code: string }[]>`
   SELECT permission_code AS code FROM access_role_permissions
   WHERE role_code=${profile.role} AND permission_code IN (${Prisma.join(required)})
   FOR SHARE`
  if (permissions.length !== required.length) throw new ProfileError('forbidden')
  return profile.organizationId
}

/** Не раскрывает организацию и преобразует проверенный БД uint32 для gRPC. */
function snapshot({ id, name, address, isActive, revision }: SalesPoint) {
  return { salesPointId: id, name, address, isActive, revision: Number(revision) }
}

/** Проверяет принадлежность до сравнения ревизии, чтобы чужая запись не отличалась от отсутствующей. */
async function change(tx: Transaction, organizationId: string, command: PointCommand) {
  const { salesPointId: id, name, address } = command
  if (command.operation === 'create')
    return tx.salesPoint.create({ data: { id, organizationId, name, address } })
  const [current] = await tx.$queryRaw<{ revision: bigint }[]>`
   SELECT revision FROM sales_points
   WHERE id=${id}::uuid AND organization_id=${organizationId}::uuid FOR UPDATE`
  if (!current) throw new ProfileError('not_found')
  const revision = nextPointRevision(Number(current.revision), command.expectedRevision)
  return tx.salesPoint.update({
    where: { id, organizationId },
    data: { name, address, isActive: command.isActive, revision },
  })
}

/** Хранит текущее состояние отдельно от неизменяемых ответов на команды. */
export class PrismaPointDirectory implements PointDirectoryRepository {
  /** Использует существующий пул Partners. */
  constructor(private readonly db: PartnersDatabase) {}

  /** Фильтрует до ограничения страницы, не требуя активности пограничной записи. */
  async list(
    actorUserId: string,
    mode: PointList,
    after: (organizationId: string) => string | undefined,
    take: number,
  ) {
    return this.db.$transaction(async (tx) => {
      const organizationId = await authorize(tx, actorUserId, mode)
      const boundary = after(organizationId)
      const rows = await tx.salesPoint.findMany({
        where: {
          organizationId,
          ...(mode === 'campaign' && { isActive: true }),
          ...(boundary && { id: { gt: boundary } }),
        },
        orderBy: { id: 'asc' },
        take,
      })
      return { organizationId, points: rows.map(snapshot) }
    })
  }

  /** Сначала проверяет доступ, затем повтор команды и только после этого меняет точку. */
  async save(command: PointCommand) {
    return this.db.$transaction(async (tx) => {
      const { actorUserId, idempotencyKey, operation, requestHash } = command
      const organizationId = await authorize(tx, actorUserId, 'manage')
      const key = { actorUserId, organizationId, idempotencyKey }
      const receipt = await tx.salesPointReceipt.findUnique({
        where: { actorUserId_organizationId_idempotencyKey: key },
      })
      if (receipt) {
        if (receipt.operation !== operation || receipt.requestHash !== requestHash)
          throw new ProfileError('point_conflict')
        const { salesPointId, name, address, isActive, revision } = receipt
        return { salesPointId, name, address, isActive, revision: Number(revision) }
      }
      const point = snapshot(await change(tx, organizationId, command))
      await tx.salesPointReceipt.create({ data: { ...key, operation, requestHash, ...point } })
      return point
    })
  }
}
