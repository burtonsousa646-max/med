/** Команда Gateway с идентификатором менеджера из подтверждённой сессии. */
export interface AssignBranch {
  actorUserId: string
  employeeId: string
  branchId: string
  expectedRevision: number
  idempotencyKey: string
}

/** Хранит историю переводов и соответствия регионов филиалам в Partners. */
export interface BranchRepository {
  /** Проверяет роли, ключ и ревизию в одной транзакции с записью назначения. */
  assign(command: AssignBranch): Promise<{ branchId: string; revision: number }>
  /** Возвращает все соответствия для запрошенных регионов одним снимком. */
  mappings(regionIds: string[]): Promise<{ regionId: string; branchId: string }[]>
}
