import { ApiRequestError } from '@platform/api-client'
import { getUser } from '../store/appStore'
import { setSessionStatus } from '../store/sessionStore'
import type { SessionApiCallbacks } from './session'

interface SessionCallbackDependencies {
  getGeneration: () => number
  clearSession: () => void
}

/** Создаёт обработчики событий middleware для состояния сессии. */
export function createSessionCallbacks({
  getGeneration,
  clearSession,
}: SessionCallbackDependencies): Omit<SessionApiCallbacks, 'onSectionDenied'> {
  return {
    getGeneration,
    onInvalidSession: clearSession,
    onRefreshStart: () => {
      if (getUser()) setSessionStatus('refreshing')
    },
    onRefreshSuccess: () => {
      if (getUser()) setSessionStatus('authenticated')
    },
    onRefreshFailure: (error) => {
      if (error instanceof ApiRequestError && error.status === 401) {
        clearSession()
        return
      }

      setSessionStatus('error')
    },
  }
}
