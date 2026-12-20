import { randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { AssignEmployeeBranch, ResolvePlacementBranch } from './branches.ts'

describe('006/T14 — назначения филиалов', () => {
  it('отклоняет неверный UUID и непредставимую ревизию до записи', async () => {
    const assign = vi.fn()
    const operation = new AssignEmployeeBranch({ assign })
    const command = {
      employeeId: randomUUID(),
      actorUserId: randomUUID(),
      branchId: randomUUID(),
      idempotencyKey: randomUUID(),
      expectedRevision: 0,
    }
    for (const change of [
      { employeeId: '' },
      { actorUserId: '1' },
      { idempotencyKey: 'x' },
      { branchId: '?' },
      { expectedRevision: -1 },
      { expectedRevision: 1.1 },
      { expectedRevision: 0xffffffff },
    ]) {
      await expect(operation.execute({ ...command, ...change })).rejects.toMatchObject({
        reason: 'invalid_input',
      })
    }
    expect(assign).not.toHaveBeenCalled()
  })

  it('не запрашивает справочник для размещения по всей стране', async () => {
    const mappings = vi.fn()
    const operation = new ResolvePlacementBranch({ mappings })
    expect(await operation.execute([])).toEqual({})
    await expect(operation.execute([' '])).rejects.toMatchObject({ reason: 'invalid_input' })
    expect(mappings).not.toHaveBeenCalled()
  })

  it('не маскирует сбой чтения ручным распределением', async () => {
    const failure = new Error('Справочник недоступен')
    const operation = new ResolvePlacementBranch({ mappings: vi.fn().mockRejectedValue(failure) })
    await expect(operation.execute(['a'])).rejects.toBe(failure)
  })
})
