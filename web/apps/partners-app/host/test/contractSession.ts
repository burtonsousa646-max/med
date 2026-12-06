import { createApi } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'
import type { AppState, SessionState } from '@platform/web-session-context'
import { QueryClient } from '@tanstack/react-query'
import { Store } from '@tanstack/react-store'
import { checkSession, createSessionContext } from '../src/hooks/session'

export function createContractSession(url: string, fetcher: typeof fetch = fetch) {
  const api = createApi<paths>({ baseUrl: `${url}/api`, fetch: fetcher })
  const store = new Store<SessionState>({ api, status: 'checking' })
  const appStore = new Store<AppState>({ user: null })
  const context = createSessionContext({ api, store, appStore, queryClient: new QueryClient() })
  const session = { checkSession: () => checkSession(context) }
  return { session, store, appStore }
}
