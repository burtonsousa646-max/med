import { SessionContext } from './context'
import type { SessionProviderProps } from './session.types'

export function SessionProvider({ store, appStore, actions, children }: SessionProviderProps) {
  return <SessionContext value={{ store, appStore, actions }}>{children}</SessionContext>
}
