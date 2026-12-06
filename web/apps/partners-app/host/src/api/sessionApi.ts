import { refreshSession } from './sessionRequests'
import type { SessionApiDependencies, RequestSnapshot } from './sessionApi.types'

const excludedPaths = new Set([
  '/v1/auth/email',
  '/v1/auth/sessions',
  '/v1/auth/sessions/refresh',
  '/v1/feature-flags/{web-app}',
])

export function installSessionMiddleware({ api, queryClient, callbacks }: SessionApiDependencies) {
  let refreshVersion = 0
  let refreshPromise: Promise<void> | undefined
  let refreshAbort: AbortController | undefined
  const requests = new Map<string, RequestSnapshot>()
  api.use({
    onRequest: ({ request, schemaPath, id }) => {
      if (excludedPaths.has(schemaPath) || schemaPath.startsWith('/v1/suggestions/')) return
      let retry: Request | null = null
      try {
        retry = request.clone()
      } catch {
        // Тело запроса нельзя воспроизвести.
      }
      requests.set(id, {
        request: retry,
        generation: callbacks.getGeneration(),
        refreshVersion: refreshVersion,
      })
    },
    onError: ({ id }) => {
      requests.delete(id)
    },
    onResponse: async ({ response, id, options }) => {
      const snapshot = requests.get(id)
      requests.delete(id)
      if (!snapshot) return response
      assertGeneration(snapshot.generation)
      if (response.status !== 401) return response
      let code: unknown
      try {
        code = ((await response.clone().json()) as { code?: unknown }).code
      } catch {
        code = undefined
      }
      assertGeneration(snapshot.generation)
      if (code !== 'access_expired') {
        callbacks.onInvalidSession()
        return response
      }
      if (snapshot.refreshVersion === refreshVersion) await refresh()
      assertGeneration(snapshot.generation)
      if (!snapshot.request) return response
      const fetchRequest = options.fetch
      const retried = await fetchRequest(snapshot.request)
      assertGeneration(snapshot.generation)
      if (retried.status === 401) callbacks.onInvalidSession()
      return retried
    },
  })

  function cancelRefresh() {
    refreshAbort?.abort()
    refreshAbort = undefined
    refreshPromise = undefined
  }

  function assertGeneration(expected: number) {
    if (callbacks.getGeneration() !== expected)
      throw new DOMException('Сессия изменилась', 'AbortError')
  }

  async function refresh(): Promise<void> {
    if (refreshPromise) return refreshPromise
    const expected = callbacks.getGeneration()
    const abort = new AbortController()
    refreshAbort = abort
    callbacks.onRefreshStart()
    const mutation = queryClient.getMutationCache().build(queryClient, {
      mutationFn: async () => {
        await refreshSession(api, abort.signal)
      },
      retry: false,
    })
    const operation = mutation
      .execute(undefined)
      .then(() => {
        assertGeneration(expected)
        refreshVersion += 1
        callbacks.onRefreshSuccess()
      })
      .catch((error: unknown) => {
        if (callbacks.getGeneration() === expected) callbacks.onRefreshFailure(error)
        throw error
      })
      .finally(() => {
        if (refreshPromise === operation) refreshPromise = undefined
        if (refreshAbort === abort) refreshAbort = undefined
      })
    refreshPromise = operation
    return operation
  }
  return { cancelRefresh }
}
