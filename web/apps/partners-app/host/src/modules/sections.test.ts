import { describe, expect, it, vi } from 'vitest'
import { findSection, getAllowedSection, sections } from './sections'
import type { AppAccess, AppSection } from './sections'

const load = vi.fn()
const stats: AppSection = { ...sections[2]!, permission: 'fixture.section', load }
const access: AppAccess = {
  owner: 'user',
  role: 'partner-employee',
  permissions: ['fixture.section'],
  flags: { 'app.section.stats': true },
  deniedSections: [],
}

describe('010/T6: допуск к загрузке разделов', () => {
  it('R1.2 и R6.2: отличает зарегистрированные адреса от неизвестных', () => {
    for (const item of sections) expect(findSection(item.href)?.id).toBe(item.id)
    expect(findSection('/app/unknown')).toBeUndefined()
    expect(findSection('/app/stats/extra')).toBeUndefined()
  })

  it('R3.3–R3.5: блокирует загрузчик при выключенном флаге или отсутствии права', () => {
    expect(getAllowedSection(stats, { ...access, flags: {} })).toBeUndefined()
    expect(
      getAllowedSection(stats, { ...access, flags: { 'app.section.stats': false } }),
    ).toBeUndefined()
    expect(getAllowedSection(stats, { ...access, permissions: [] })).toBeUndefined()
    expect(getAllowedSection(stats, null)).toBeUndefined()
    expect(getAllowedSection(stats, { ...access, deniedSections: ['stats'] })).toBeUndefined()
    expect(load).not.toHaveBeenCalled()
  })

  it('R3.1 и R4.4: предоставляет загрузчик только при обоих подтверждениях', () => {
    expect(getAllowedSection(stats, access)).toEqual(stats)
    expect(getAllowedSection(sections[2]!, access)).toBeUndefined()
    expect(load).not.toHaveBeenCalled()
  })
})
