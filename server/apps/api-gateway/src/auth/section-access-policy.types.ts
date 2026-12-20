/** Область операций сотрудника действительна только для текущего запроса. */
export type StaffScope =
  { userId: string; kind: 'all' } | { userId: string; kind: 'branch'; branchId: string }
