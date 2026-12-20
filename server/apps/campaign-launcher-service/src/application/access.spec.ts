import { randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { authorize, cursor, position } from './access.ts'

describe('004 — доступ к кабинету', () => {
  it('R2.1 — отсекает гостя до вызова Partners', async () => {
    const current = vi.fn()
    await expect(authorize({ current }, undefined, 'read')).rejects.toMatchObject({
      reason: 'unauthenticated',
    })
    expect(current).not.toHaveBeenCalled()
  })
  it('R2.4 — требует и раздел, и действие', async () => {
    const userId = randomUUID()
    for (const permissions of [['my-campaigns.access'], ['campaigns.read']]) {
      const current = () => Promise.resolve({ userId, permissions, manager: true, profile: {} })
      await expect(authorize({ current }, { userId, companyId: '' }, 'read')).rejects.toMatchObject(
        { reason: 'forbidden' },
      )
    }
  })
  it('R2.8 — курсор содержит дату и UUID, неверная позиция отклоняется', () => {
    const page = { id: randomUUID(), updatedAt: new Date() }
    expect(position(cursor(page))).toEqual(page)
    for (const invalid of ['', '!', cursor(page) + '=', 'a'.repeat(82)])
      expect(() => position(invalid)).toThrow('invalid')
  })
})
