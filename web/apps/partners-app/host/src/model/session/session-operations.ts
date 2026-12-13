import { ApiRequestError, type Client } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'
import { featureFlagsQueryKey } from '@platform/web-feature-flags'
import type { SessionState } from '@platform/web-session-context'
import type { QueryClient } from '@tanstack/react-query'
import type { Store } from '@tanstack/react-store'

import { installSessionMiddleware, profileQuery } from '../../api'
import { allowedBinding, sections } from '../../model/sections'
import { initialAppState, type AppState } from '../../store/appStore'

interface SessionDependencies {
  appStore: Store<AppState>
  api: Client<paths>
  queryClient: QueryClient
  store: Store<SessionState>
}

interface SessionContext extends SessionDependencies {
  generation: number
  checkPromise: Promise<void> | undefined
  requests: ReturnType<typeof installSessionMiddleware>
}

/** Связывает состояние сессии с ответами API и обновлением токена. */
export function createSessionContext(dependencies: SessionDependencies): SessionContext {
  const context: SessionContext = {
    ...dependencies,
    generation: 0,
    checkPromise: undefined,
    requests: installSessionMiddleware({
      ...dependencies,
      callbacks: {
        getGeneration: () => context.generation,
        onInvalidSession: () => {
          clearSession(context)
        },
        onRefreshStart: () => {
          // Фоновое обновление относится к уже подтверждённому пользователю.
          if (context.appStore.get().user)
            context.store.setState((state) => ({ ...state, status: 'refreshing' }))
        },
        onRefreshSuccess: () => {
          if (context.appStore.get().user)
            context.store.setState((state) => ({ ...state, status: 'authenticated' }))
        },
        onSectionDenied: (section) => {
          // Запрет относится к одному разделу. Меню обновляем вместе с правами.
          const { access } = context.appStore.get()
          if (!access || access.deniedSections.includes(section)) return
          const nextAccess = {
            ...access,
            deniedSections: [...access.deniedSections, section],
          }
          const sidebarMenu = sections.filter((entry) => allowedBinding(entry, nextAccess))
          context.appStore.setState((state) => ({ ...state, access: nextAccess, sidebarMenu }))
        },
        onRefreshFailure: (error) => {
          // Ответ 401 завершает сессию. При временном сбое сохраняем данные пользователя.
          if (error instanceof ApiRequestError && error.status === 401) clearSession(context)
          else showError(context)
        },
      },
    }),
  }
  return context
}

/** Сбрасывает состояние сессии и кеш приватных запросов. */
export function clearSession(context: SessionContext) {
  // Поздние ответы со старым поколением больше не могут восстановить сессию.
  context.generation += 1
  context.requests.cancelRefresh()
  context.checkPromise = undefined
  context.store.setState((state) => ({ ...state, status: 'anonymous' }))
  context.appStore.setState(() => initialAppState)
  const isPrivate = (query: { queryKey: readonly unknown[] }) =>
    query.queryKey[0] !== featureFlagsQueryKey[0]
  void context.queryClient.cancelQueries({ predicate: isPrivate })
  context.queryClient.removeQueries({ predicate: isPrivate })
}

/** Подтверждает сессию по профилю. Одновременные проверки используют один запрос. */
export function checkSession(context: SessionContext): Promise<void> {
  if (context.checkPromise) return context.checkPromise

  const expected = context.generation

  // Индикатор проверки нужен при первом открытии, пока профиль ещё неизвестен.
  if (!context.appStore.get().user) {
    context.store.setState((state) => ({ ...state, status: 'checking' }))
  }

  const operation = context.queryClient
    .query(profileQuery(context.api))
    .then((profile) => {
      if (context.generation !== expected) throw new DOMException('Сессия изменилась', 'AbortError')

      context.appStore.setState((state) => {
        // Права и меню сохраняются только при повторной проверке того же пользователя.
        if (state.user?.userId === profile.userId) return state
        return { ...initialAppState, user: { userId: profile.userId } }
      })

      // Каркас использует профиль, как только сессия становится подтверждённой.
      context.store.setState((state) => ({
        ...state,
        status: 'authenticated',
      }))
    })
    .catch((error: unknown) => {
      if (context.generation !== expected) throw error

      // Только ответ 401 означает, что текущую сессию нужно сбросить.
      if (error instanceof ApiRequestError && error.status === 401) clearSession(context)
      else showError(context)

      throw error
    })
    .finally(() => {
      // После сброса сессии уже могла начаться другая проверка.
      if (context.checkPromise === operation) context.checkPromise = undefined
    })

  context.checkPromise = operation

  return operation
}

function showError(context: SessionContext) {
  context.store.setState((state) => ({ ...state, status: 'error' }))
}
