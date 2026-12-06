import { ApiProvider } from '@platform/api-client'
import { FeatureFlagsProvider } from '@platform/web-feature-flags'
import { QueryClientProvider } from '@tanstack/react-query'

import { api, loadFlags, queryClient } from '../../api'
import { navigateAfterLogin, RouterProvider } from '../RouterProvider'
import { SessionProvider } from '../SessionProvider'

const loadAppFlags = (signal: AbortSignal) => loadFlags(api, signal)

export function AppProviders() {
  return (
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={api}>
        <SessionProvider navigateAfterLogin={navigateAfterLogin}>
          <FeatureFlagsProvider load={loadAppFlags}>
            <RouterProvider />
          </FeatureFlagsProvider>
        </SessionProvider>
      </ApiProvider>
    </QueryClientProvider>
  )
}
