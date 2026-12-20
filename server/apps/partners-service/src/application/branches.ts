import { checkedId, ProfileError } from '../domain'
import type { AssignBranch, BranchRepository } from './branch.repository.ts'

/** Назначение сотрудника по ADR 0018. */
export class AssignEmployeeBranch {
  /** Принимает порт собственного справочника Partners. */
  constructor(private readonly repository: Pick<BranchRepository, 'assign'>) {}

  /** Нулевая ревизия означает первое назначение. Результат должен помещаться в uint32. */
  async execute(command: AssignBranch) {
    const { expectedRevision } = command
    if (
      !Number.isInteger(expectedRevision) ||
      expectedRevision < 0 ||
      expectedRevision >= 0xffffffff
    )
      throw new ProfileError('invalid_input')
    return this.repository.assign({
      actorUserId: checkedId(command.actorUserId),
      employeeId: checkedId(command.employeeId),
      branchId: checkedId(command.branchId),
      idempotencyKey: checkedId(command.idempotencyKey),
      expectedRevision,
    })
  }
}

/** Распределяет размещение по соответствиям из справочника. */
export class ResolvePlacementBranch {
  /** Принимает порт чтения географии. */
  constructor(private readonly repository: Pick<BranchRepository, 'mappings'>) {}

  /** Только полное и однозначное покрытие позволяет избежать ручного распределения. */
  async execute(regionIds: string[]): Promise<{ branchId?: string }> {
    if (!regionIds.length) return {}
    if (regionIds.some((id) => !id.trim())) throw new ProfileError('invalid_input')
    const regions = new Set(regionIds)
    const rows = await this.repository.mappings([...regions])
    const [first] = rows
    if (!first || rows.length !== regions.size) return {}
    for (const row of rows) {
      if (!regions.delete(row.regionId) || row.branchId !== first.branchId) return {}
    }
    return { branchId: first.branchId }
  }
}
