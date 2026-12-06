import { ApiRequestError } from '@platform/api-client'
import { featureFlagsQueryKey } from '@platform/web-feature-flags'
import { installSessionMiddleware, profileQuery } from '../../api'
import type { SessionContext, SessionDependencies } from './sessionOperations.types'

import { userFromProfile } from '../../store'

export function createSessionContext(dependencies: SessionDependencies): SessionContext {
  const context: SessionContext = {
    ...dependencies,
    generation: 0,
    checkPromise: undefined,
    returnPath: '/app/dashboard',
    requests: installSessionMiddleware({
      ...dependencies,
      callbacks: {
        getGeneration: () => context.generation,
        onInvalidSession: () => {
          clearSession(context)
        },
        onRefreshStart: () => {
          if (context.appStore.get().user)
            context.store.setState((state) => ({ ...state, status: 'refreshing' }))
        },
        onRefreshSuccess: () => {
          if (context.appStore.get().user)
            context.store.setState((state) => ({ ...state, status: 'authenticated' }))
        },
        onRefreshFailure: (error) => {
          if (error instanceof ApiRequestError && error.status === 401) clearSession(context)
          else showError(context)
        },
      },
    }),
  }
  return context
}

export function clearSession(context: SessionContext) {
  context.generation += 1
  context.requests.cancelRefresh()
  context.checkPromise = undefined
  context.store.setState((state) => ({ ...state, status: 'anonymous' }))
  context.appStore.setState(() => ({ user: null }))
  const isPrivate = (query: { queryKey: readonly unknown[] }) =>
    query.queryKey[0] !== featureFlagsQueryKey[0]
  void context.queryClient.cancelQueries({ predicate: isPrivate })
  context.queryClient.removeQueries({ predicate: isPrivate })
}

export function checkSession(context: SessionContext): Promise<void> {
  if (context.checkPromise) return context.checkPromise
  const expected = context.generation
  if (!context.appStore.get().user)
    context.store.setState((state) => ({ ...state, status: 'checking' }))
  const operation = context.queryClient
    .query(profileQuery(context.api))
    .then((profile) => {
      if (context.generation !== expected) throw new DOMException('Сессия изменилась', 'AbortError')
      context.appStore.setState((state) => ({ ...state, user: userFromProfile(profile) }))
      context.store.setState((state) => ({
        ...state,
        status: 'authenticated',
      }))
    })
    .catch((error: unknown) => {
      if (context.generation !== expected) throw error
      if (error instanceof ApiRequestError && error.status === 401) clearSession(context)
      else showError(context)
      throw error
    })
    .finally(() => {
      if (context.checkPromise === operation) context.checkPromise = undefined
    })
  context.checkPromise = operation
  return operation
}

export function rememberReturnPath(context: SessionContext, href: string) {
  const origin = 'https://session-return.invalid'
  try {
    const url = new URL(href, origin)
    if (
      url.origin !== origin ||
      !(url.pathname === '/app/dashboard' || url.pathname.startsWith('/app/dashboard/'))
    )
      return
    context.returnPath = `${url.pathname}${url.search}${url.hash}`
  } catch {
    return
  }
}

export function takeReturnPath(context: SessionContext) {
  const path = context.returnPath
  context.returnPath = '/app/dashboard'
  return path
}

function showError(context: SessionContext) {
  context.store.setState((state) => ({ ...state, status: 'error' }))
}
