import { unwrap, type Client } from '@platform/api-client'
import type { components, paths } from '@platform/api-client/generated/platform'
import type { QueryClient } from '@tanstack/react-query'

export interface SessionApiCallbacks {
  getGeneration: () => number
  onSectionDenied?: (section: string) => void
  onInvalidSession: () => void
  onRefreshStart: () => void
  onRefreshSuccess: () => void
  onRefreshFailure: (error: unknown) => void
}

export interface SessionApiDependencies {
  api: Client<paths>
  queryClient: QueryClient
  callbacks: SessionApiCallbacks
}

interface RequestSnapshot {
  request: Request | null
  generation: number
  refreshVersion: number
}

const excludedPaths = new Set([
  '/v1/auth/email',
  '/v1/auth/sessions',
  '/v1/auth/sessions/refresh',
  '/v1/feature-flags/{web-app}',
])

/** Обновляет истёкшую сессию и повторяет запросы, которые отклонил Gateway. */
export function installSessionMiddleware({ api, queryClient, callbacks }: SessionApiDependencies) {
  // Версия увеличивается после успешного обновления токена в рамках текущей сессии.
  // По ней отличаем запоздавший 401 от отказа, для которого ещё нужен refresh.
  let refreshVersion = 0
  let refreshPromise: Promise<void> | undefined
  let refreshAbort: AbortController | undefined
  const requests = new Map<string, RequestSnapshot>()

  api.use({
    onRequest: ({ request, schemaPath, id }) => {
      // Вход, выход, само обновление и публичные запросы обрабатывают свои ошибки самостоятельно.
      if (excludedPaths.has(schemaPath) || schemaPath.startsWith('/v1/suggestions/')) {
        return
      }

      // Копию для возможного повтора создаём до отправки, пока тело запроса доступно для чтения.
      let retry: Request | null = null
      try {
        retry = request.clone()
      } catch {
        // Даже без копии сохраняем поколение и версию, чтобы обработать отказ сессии.
      }

      requests.set(id, {
        request: retry,
        generation: callbacks.getGeneration(),
        refreshVersion,
      })
    },

    onError: ({ id }) => {
      // При сетевой ошибке onResponse не вызовется, поэтому удаляем сохранённую копию здесь.
      requests.delete(id)
    },

    onResponse: async ({ response, id, options }) => {
      // Забираем снимок один раз, чтобы копия запроса не оставалась в памяти после ответа.
      const snapshot = requests.get(id)
      requests.delete(id)

      if (!snapshot) return response

      assertGeneration(snapshot.generation)
      if (response.status !== 401) {
        return observeSectionDenial(response, snapshot.generation)
      }

      // Читаем копию ответа, чтобы исходное тело ошибки оставалось доступным вызывающему коду.
      let code: unknown
      try {
        code = ((await response.clone().json()) as { code?: unknown }).code
      } catch {
        code = undefined
      }

      // Пока читали тело, пользователь мог выйти или войти заново.
      assertGeneration(snapshot.generation)

      // Только access_expired подтверждает, что Gateway отклонил запрос до выполнения операции.
      if (code !== 'access_expired') {
        callbacks.onInvalidSession()
        return response
      }

      // Другой запрос мог уже обновить токен, пока исходный запрос ожидал ответа.
      if (snapshot.refreshVersion === refreshVersion) {
        await refresh()
      }

      assertGeneration(snapshot.generation)
      if (!snapshot.request) return response

      // Отправляем копию напрямую через fetch клиента. Повтор обходит middleware
      // и потому не запускает ещё один refresh при повторном 401.
      const fetchRequest = options.fetch
      const retried = await fetchRequest(snapshot.request)

      assertGeneration(snapshot.generation)
      if (retried.status === 401) {
        callbacks.onInvalidSession()
      }

      return observeSectionDenial(retried, snapshot.generation)
    },
  })

  async function observeSectionDenial(response: Response, expected: number) {
    if (response.status === 403 && callbacks.onSectionDenied) {
      // Скрываем раздел только по явному коду запрета раздела. Запрет отдельного
      // действия обрабатывает вызывающий код, поэтому исходное тело сохраняем.
      const body = (await response
        .clone()
        .json()
        .catch(() => null)) as Partial<components['schemas']['SectionAccessDenied']> | null

      // Поздний ответ прежней сессии не должен менять доступы текущего пользователя.
      assertGeneration(expected)
      if (body?.code === 'section_access_denied' && typeof body.details?.section === 'string') {
        callbacks.onSectionDenied(body.details.section)
      }
    }

    return response
  }

  function cancelRefresh() {
    // При сбросе сессии отменяем запрос и сразу освобождаем ссылки для следующей проверки.
    refreshAbort?.abort()
    refreshAbort = undefined
    refreshPromise = undefined
  }

  function assertGeneration(expected: number) {
    if (callbacks.getGeneration() !== expected)
      throw new DOMException('Сессия изменилась', 'AbortError')
  }

  async function refresh(): Promise<void> {
    // Параллельные ответы с access_expired ждут одну операцию обновления.
    if (refreshPromise) return refreshPromise

    const expected = callbacks.getGeneration()
    const abort = new AbortController()
    refreshAbort = abort
    callbacks.onRefreshStart()

    // Автоматические повторы отключены. Ошибку обновления обрабатывает сессия,
    // а ожидающие запросы получают ту же ошибку.
    const mutation = queryClient.getMutationCache().build(queryClient, {
      mutationFn: async () => {
        await refreshSession(api, abort.signal)
      },
      retry: false,
    })

    const operation = mutation
      .execute(undefined)
      .then(() => {
        // Учитываем результат обновления только для сессии, которая его запустила.
        assertGeneration(expected)

        refreshVersion += 1
        callbacks.onRefreshSuccess()
      })
      .catch((error: unknown) => {
        // Отмена при смене сессии не должна показывать ошибку в новой сессии.
        if (callbacks.getGeneration() === expected) {
          callbacks.onRefreshFailure(error)
        }

        throw error
      })
      .finally(() => {
        // После отмены уже могло стартовать новое обновление. Очищаем только свои ссылки.
        if (refreshPromise === operation) refreshPromise = undefined
        if (refreshAbort === abort) refreshAbort = undefined
      })

    refreshPromise = operation

    return operation
  }

  return { cancelRefresh }
}

/** Запрашивает у Gateway обновление сессионных cookie. */
async function refreshSession(api: Client<paths>, signal: AbortSignal) {
  unwrap(await api.POST('/v1/auth/sessions/refresh', { signal }))
}
