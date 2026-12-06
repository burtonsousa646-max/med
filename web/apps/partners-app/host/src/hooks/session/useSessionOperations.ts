import { featureFlagsQueryKey } from '@platform/web-feature-flags'
import type { SessionActions } from '@platform/web-session-context'
import { useMemo } from 'react'
import { api, queryClient } from '../../api'
import { appStore, sessionStore } from '../../store'
import {
  checkSession,
  clearSession,
  createSessionContext,
  rememberReturnPath,
  takeReturnPath,
} from './sessionOperations'

const context = createSessionContext({ api, queryClient, appStore, store: sessionStore })
const operations = {
  checkSession: () => checkSession(context),
  clearSession: () => {
    clearSession(context)
  },
  rememberReturnPath: (href: string) => {
    rememberReturnPath(context, href)
  },
}

export function useSessionOperations() {
  return useMemo(() => operations, [])
}

export function useSessionActions(
  navigateAfterLogin: (href: string) => Promise<void>,
): SessionActions {
  return useMemo(
    () => ({
      onAuthenticated: async () => {
        await operations.checkSession()
        void queryClient.invalidateQueries({ queryKey: featureFlagsQueryKey })
        await navigateAfterLogin(takeReturnPath(context))
      },
    }),
    [navigateAfterLogin],
  )
}
