import { randomUUID } from 'node:crypto'
import { it, expect, vi } from 'vitest'
import { PointDirectory } from './point-directory.ts'
import { nextPointRevision } from '../domain'

const input = {
  actorUserId: randomUUID(),
  idempotencyKey: randomUUID(),
  name: ' Магазин ',
  address: ' Москва ',
}
const update = { ...input, salesPointId: randomUUID(), expectedRevision: 1, isActive: false }

it('R5.6 — отклоняет пустые поля, пропуск активности и неверную версию до записи', async () => {
  const save = vi.fn()
  const directory = new PointDirectory({ save, list: vi.fn() })
  for (const change of [
    { name: '  ' },
    { address: '\t' },
    { isActive: undefined },
    { expectedRevision: 0 },
    { expectedRevision: 1.5 },
    { salesPointId: 'bad' },
  ]) {
    await expect(directory.update({ ...update, ...change })).rejects.toMatchObject({
      reason: 'invalid_input',
    })
  }
  await expect(directory.create({ ...input, address: ' ' })).rejects.toMatchObject({
    reason: 'invalid_input',
  })
  expect(save).not.toHaveBeenCalled()
})

it('R5.8 — не допускает переполнения и изменения устаревшей версии', () => {
  expect(nextPointRevision(1, 1)).toBe(2)
  expect(() => nextPointRevision(2, 1)).toThrow('point_conflict')
  expect(() => nextPointRevision(0xffffffff, 0xffffffff)).toThrow('point_conflict')
})

it('проверяет размер страницы до обращения к справочнику', async () => {
  const list = vi.fn()
  const directory = new PointDirectory({ save: vi.fn(), list })
  for (const limit of [0, 1.5, 101])
    await expect(
      directory.list('org', { actorUserId: input.actorUserId, limit }),
    ).rejects.toMatchObject({ reason: 'invalid_input' })
  expect(list).not.toHaveBeenCalled()
})
