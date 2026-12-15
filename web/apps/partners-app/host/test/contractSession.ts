import { createApi } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'
import { QueryClient } from '@tanstack/react-query'
import { createSessionController } from '../src/api/session-controller'
import { appStore, denySection, initialAppState } from '../src/store/appStore'
import { sessionStore, setSessionStatus } from '../src/store/sessionStore'

export function createContractSession(url: string, fetcher: typeof fetch = fetch) {
  const api = createApi<paths>({ baseUrl: `${url}/api`, fetch: fetcher })
  setSessionStatus('checking')
  appStore.setState(() => initialAppState)
  const session = createSessionController({
    api,
    queryClient: new QueryClient(),
    onSectionDenied: denySection,
  })
  session.initialize()
  return { session, store: sessionStore, appStore }
}
