import { useEffect, type ReactNode } from 'react'
import { SessionProvider as SharedSessionProvider } from '@platform/web-session-context'
import { appStore, sessionStore } from '../../store'
import { useSessionActions, useSessionOperations } from '../../hooks/session'

export function SessionProvider({ children }: { children: ReactNode }) {
  const actions = useSessionActions()
  const { checkSession } = useSessionOperations()
  useEffect(() => {
    void checkSession().catch(() => undefined)
  }, [checkSession])
  return (
    <SharedSessionProvider store={sessionStore} appStore={appStore} actions={actions}>
      {children}
    </SharedSessionProvider>
  )
}
