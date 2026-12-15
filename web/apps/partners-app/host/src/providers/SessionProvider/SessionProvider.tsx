import { useEffect } from 'react'
import { SessionProvider as SharedSessionProvider } from '@platform/web-session-context'
import { useSelector } from '@tanstack/react-store'
import { checkSession } from '../../session'
import { appStore } from '../../store/appStore'
import { sessionStore } from '../../store/sessionStore'
import type { SessionProviderProps } from './SessionProvider.types'
import { useSessionActions } from './useSessionActions'

/** Подключает общую сессию host к роутеру и загружаемым модулям. */
export function SessionProvider({ children, navigateAfterLogin }: SessionProviderProps) {
  const user = useSelector(appStore, (state) => state.user)
  const actions = useSessionActions(checkSession, navigateAfterLogin)
  useEffect(() => {
    // Ошибка уже записывается в состояние сессии, которое читает каркас.
    void checkSession().catch(() => undefined)
  }, [])
  return (
    <SharedSessionProvider store={sessionStore} user={user} actions={actions}>
      {children}
    </SharedSessionProvider>
  )
}
