import { ApiProvider } from '@platform/api-client'
import { FeatureFlagsProvider } from '@platform/web-feature-flags'
import { SessionProvider } from '@platform/web-session-context'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'

import { api } from '../../api'
import { loadFlags } from '../../feature-flags/loadFlags'
import { router } from '../../router'
import { sessionActions, sessionStore } from '../../store/session'

const queryClient = new QueryClient()
const loadAppFlags = (signal: AbortSignal) => loadFlags(api, signal)

export function AppProviders() {
  return (
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={api}>
        <SessionProvider store={sessionStore} actions={sessionActions}>
          <FeatureFlagsProvider load={loadAppFlags}>
            <RouterProvider router={router} />
          </FeatureFlagsProvider>
        </SessionProvider>
      </ApiProvider>
    </QueryClientProvider>
  )
}
