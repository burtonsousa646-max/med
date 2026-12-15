import { ApiRequestError, type Client } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'
import { featureFlagsQueryKey } from '@platform/web-feature-flags'
import type { QueryClient } from '@tanstack/react-query'

import { clearAppStore, getUser, setUser } from '../store/appStore'
import { setSessionStatus } from '../store/sessionStore'
import { profileQuery } from './profile'
import { createSessionCallbacks } from './session-callbacks'
import { installSessionMiddleware } from './session'

interface SessionDependencies {
  api: Client<paths>
  queryClient: QueryClient
  onSectionDenied?: (section: string) => void
}

/** Создаёт операции сессии; middleware подключается отдельно при запуске host. */
export function createSessionController({
  api,
  queryClient,
  onSectionDenied,
}: SessionDependencies) {
  let generation = 0
  let checkPromise: Promise<void> | undefined
  let requests: ReturnType<typeof installSessionMiddleware> | undefined

  function clearSession() {
    // Поздние ответы старой сессии не могут восстановить пользователя.
    generation += 1
    requests?.cancelRefresh()
    checkPromise = undefined
    setSessionStatus('anonymous')
    clearAppStore()

    const isPrivate = (query: { queryKey: readonly unknown[] }) =>
      query.queryKey[0] !== featureFlagsQueryKey[0]
    void queryClient.cancelQueries({ predicate: isPrivate })
    queryClient.removeQueries({ predicate: isPrivate })
  }

  function initialize() {
    // Повторный вызов не должен подключать middleware к клиенту дважды.
    if (requests) return

    const callbacks = createSessionCallbacks({
      getGeneration: () => generation,
      clearSession,
    })
    requests = installSessionMiddleware({
      api,
      queryClient,
      callbacks: {
        ...callbacks,
        onSectionDenied,
      },
    })
  }

  function checkSession(): Promise<void> {
    if (checkPromise) return checkPromise

    const expected = generation
    if (!getUser()) setSessionStatus('checking')

    const operation = queryClient
      .query(profileQuery(api))
      .then((profile) => {
        if (generation !== expected) throw new DOMException('Сессия изменилась', 'AbortError')

        setUser({ userId: profile.userId })
        setSessionStatus('authenticated')
      })
      .catch((error: unknown) => {
        if (generation !== expected) throw error

        if (error instanceof ApiRequestError && error.status === 401) clearSession()
        else setSessionStatus('error')

        throw error
      })
      .finally(() => {
        // Не удаляем проверку, которая могла начаться после сброса сессии.
        if (checkPromise === operation) checkPromise = undefined
      })

    checkPromise = operation
    return operation
  }

  return { initialize, checkSession, clearSession }
}
