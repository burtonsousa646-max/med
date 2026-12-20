import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { applyLocks, initialContent, normalize } from './draft.ts'
import type { Content } from './draft.types.ts'

const empty: Content = {
  business: { inn: '', phone: '', locations: [] },
  proposal: { regionIds: [] },
}
const actor = {
  userId: randomUUID(),
  permissions: [],
  manager: true,
  profile: { email: 'person@example.test' },
}

describe('004 — снимок черновика', () => {
  it('R1.3 — одного открытия и предзаполнения недостаточно', () => {
    expect(() => initialContent(empty, actor)).toThrow('empty')
    expect(() =>
      initialContent({ ...empty, business: { ...empty.business, ...actor.profile } }, actor),
    ).toThrow('empty')
  })
  it('R3.1–R3.4 — защищает только заполненные профильные данные', () => {
    const data = initialContent({ ...empty, business: { ...empty.business, phone: '7' } }, actor)
    expect(data.business).toMatchObject({ email: actor.profile.email, phone: '7' })
    expect(data.lockedFields).toEqual(['email'])
    expect(applyLocks(empty, data.business, data.lockedFields).business).toMatchObject({
      email: actor.profile.email,
      phone: '',
    })
    expect(() =>
      applyLocks(
        { ...empty, business: { ...empty.business, email: 'other@example.test' } },
        data.business,
        data.lockedFields,
      ),
    ).toThrow('locked')
  })
  it('R1.2 — не допускает повторения одной точки под разным регистром UUID', () => {
    const id = randomUUID()
    const locations = [id, id.toUpperCase()].map((salesPointId) => ({
      name: '',
      address: '',
      salesPointId,
    }))
    expect(() => normalize({ ...empty, business: { ...empty.business, locations } })).toThrow(
      'invalid',
    )
  })
  it('R6.1 — отклоняет несуществующую календарную дату', () => {
    expect(() =>
      normalize({ ...empty, proposal: { regionIds: [], startsOn: '2026-02-29' } }),
    ).toThrow('invalid')
  })
})
