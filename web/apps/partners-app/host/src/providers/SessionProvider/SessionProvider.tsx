import { useEffect } from 'react'
import { SessionProvider as SharedSessionProvider } from '@platform/web-session-context'
import { appStore } from '../../store/appStore'
import { sessionStore } from '../../store/sessionStore'
import { useSessionActions, useSessionOperations } from '../../hooks/session'
import type { SessionProviderProps } from './SessionProvider.types'

export function SessionProvider({ children, navigateAfterLogin }: SessionProviderProps) {
  const actions = useSessionActions(navigateAfterLogin)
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
