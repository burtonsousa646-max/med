import type { User } from './user.types'

export function userFromProfile({ userId }: { userId: string }): User {
  return { userId }
}
