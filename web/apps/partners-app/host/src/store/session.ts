import { Store } from '@tanstack/react-store'
import type { SessionActions, SessionState } from '@platform/web-session-context'

import { api } from '../api'

export const sessionStore = new Store<SessionState>({ api, status: 'checking', user: null })

// Проверка профиля и переход после входа реализуются в 005/T7 и T8.
export const sessionActions: SessionActions = {
  onAuthenticated: () => Promise.reject(new Error('Проверка сессии недоступна')),
}
