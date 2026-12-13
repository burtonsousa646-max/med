import { api, queryClient } from '../../api'
import { appStore } from '../../store/appStore'
import { sessionStore } from '../../store/sessionStore'
import { checkSession as checkSessionWithContext, createSessionContext } from './session-operations'

// Общий контекст объединяет одновременные проверки из провайдера и AppLayout.
const context = createSessionContext({ api, queryClient, appStore, store: sessionStore })

/** Проверяет сессию host по профилю пользователя. */
export function checkSession(): Promise<void> {
  return checkSessionWithContext(context)
}
