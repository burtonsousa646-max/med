import type { InvitationRole } from './invitation-role.types.ts'
import { ProfileError } from './profile.ts'

/** Допускает только явный выбор одной из двух ролей партнёра. */
export function checkedInvitationRole(value: string): InvitationRole {
  if (value !== 'partner-employee' && value !== 'partner-manager') {
    throw new ProfileError('invalid_input')
  }
  return value
}
