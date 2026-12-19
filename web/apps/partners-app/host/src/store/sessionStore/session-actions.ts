import type { SessionStatus } from '@platform/web-session-context'

import { sessionStore } from './session-store'

/** Обновляет статус сессии, сохраняя остальные данные store. */
export function setSessionStatus(status: SessionStatus) {
  sessionStore.setState((state) => ({ ...state, status }))
}
