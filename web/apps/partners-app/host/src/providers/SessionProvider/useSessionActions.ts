import type { SessionActions } from '@platform/web-session-context'
import { useMemo } from 'react'

import type { SessionProviderProps } from './SessionProvider.types'

/** После входа сначала подтверждает профиль, затем открывает кабинет. */
export function useSessionActions(
  checkSession: () => Promise<void>,
  navigateAfterLogin: SessionProviderProps['navigateAfterLogin'],
): SessionActions {
  return useMemo(
    () => ({
      onAuthenticated: async () => {
        // К моменту перехода профиль должен быть в store, чтобы кабинет запросил права.
        await checkSession()
        await navigateAfterLogin('/app')
      },
    }),
    [checkSession, navigateAfterLogin],
  )
}
