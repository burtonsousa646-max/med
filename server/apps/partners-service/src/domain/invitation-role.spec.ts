import { describe, expect, it } from 'vitest'
import { checkedInvitationRole } from './invitation-role.ts'

describe('R4.2, R4.8 — роль приглашённого', () => {
  it.each(['partner-manager', 'partner-employee'])('сохраняет выбор %s', (role) => {
    expect(checkedInvitationRole(role)).toBe(role)
  })

  it.each([
    '',
    'platform-manager-employee',
    'platform-branch-employee',
    'partner-manager ',
    'other',
  ])('отклоняет недопустимое значение «%s»', (role) => {
    expect(() => checkedInvitationRole(role)).toThrow('invalid_input')
  })
})
