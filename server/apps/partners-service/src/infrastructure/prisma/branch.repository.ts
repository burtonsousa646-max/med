import type { AssignBranch, BranchRepository } from '../../application'
import { ProfileError } from '../../domain'
import type { PartnersDatabase } from './database.ts'
import { Prisma } from './generated/client.ts'

/** Последняя запись журнала определяет филиал. Предыдущие записи остаются для аудита и повторов. */
export class PrismaBranchRepository implements BranchRepository {
  /** Использует основной пул Partners. */
  constructor(private readonly db: PartnersDatabase) {}

  /** Возвращает только пары из запрошенной географии. Ошибка чтения уходит в UNAVAILABLE. */
  async mappings(regionIds: string[]) {
    return this.db.branchRegion.findMany({ where: { regionId: { in: regionIds } } })
  }

  /** Блокирует профили в порядке UUID до проверки ролей, включая повтор команды. */
  async assign(command: AssignBranch) {
    const { actorUserId, employeeId, branchId, idempotencyKey, expectedRevision } = command
    const revision = expectedRevision + 1
    try {
      return await this.db.$transaction(async (tx) => {
        const profiles = await tx.$queryRaw<{ id: string; role: string }[]>`
          SELECT id, role_code AS role FROM user_profiles
          WHERE id IN (${actorUserId}::uuid, ${employeeId}::uuid)
          ORDER BY id FOR UPDATE`
        if (!profiles.some((p) => p.id === actorUserId && p.role === 'platform-manager-employee'))
          throw new ProfileError('forbidden')
        const employee = profiles.find((p) => p.id === employeeId)
        if (!employee) throw new ProfileError('not_found')
        if (employee.role !== 'platform-branch-employee') throw new ProfileError('forbidden')

        const journal = tx.employeeBranchAssignment
        const previous = await journal.findUnique({ where: { idempotencyKey } })
        if (previous) {
          if (
            previous.actorUserId !== actorUserId ||
            previous.employeeId !== employeeId ||
            previous.branchId !== branchId ||
            previous.revision !== BigInt(revision)
          )
            throw new ProfileError('branch_conflict')
          return { branchId, revision }
        }

        const branch = await tx.branch.findUnique({ where: { id: branchId } })
        if (!branch) throw new ProfileError('not_found')
        const latest = await journal.findFirst({
          where: { employeeId },
          orderBy: { revision: 'desc' },
          select: { revision: true },
        })
        if ((latest?.revision ?? 0n) !== BigInt(expectedRevision))
          throw new ProfileError('branch_conflict')
        await journal.create({
          data: { idempotencyKey, actorUserId, employeeId, branchId, revision },
        })
        return { branchId, revision }
      })
    } catch (error) {
      // Разные сотрудники могут одновременно получить команды с одним ключом.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ProfileError('branch_conflict')
      throw error
    }
  }
}
