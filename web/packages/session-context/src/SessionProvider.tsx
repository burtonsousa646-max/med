import { SessionContext } from './context'
import type { SessionProviderProps } from './session.types'

export function SessionProvider({ store, actions, children }: SessionProviderProps) {
  return <SessionContext value={{ store, actions }}>{children}</SessionContext>
}
