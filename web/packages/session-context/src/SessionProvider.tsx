import { SessionContext } from './context'
import type { SessionProviderProps } from './session.types'

export function SessionProvider({ store, user, actions, children }: SessionProviderProps) {
  return <SessionContext value={{ store, user, actions }}>{children}</SessionContext>
}
