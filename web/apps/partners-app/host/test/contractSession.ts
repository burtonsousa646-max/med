import { createApi } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'
import type { SessionState } from '@platform/web-session-context'
import { QueryClient } from '@tanstack/react-query'
import { Store } from '@tanstack/react-store'
import { checkSession, createSessionContext } from '../src/model/session/session-operations'
import { initialAppState, type AppState } from '../src/store/appStore'

export function createContractSession(url: string, fetcher: typeof fetch = fetch) {
  const api = createApi<paths>({ baseUrl: `${url}/api`, fetch: fetcher })
  const store = new Store<SessionState>({ api, status: 'checking' })
  const appStore = new Store<AppState>(initialAppState)
  const context = createSessionContext({ api, store, appStore, queryClient: new QueryClient() })
  const session = { checkSession: () => checkSession(context) }
  return { session, store, appStore }
}
