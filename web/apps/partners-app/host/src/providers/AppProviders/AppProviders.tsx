import { ApiProvider } from '@platform/api-client'
import { FeatureFlagsProvider } from '@platform/web-feature-flags'
import { SessionProvider } from '../SessionProvider'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'

import { api, loadFlags, queryClient } from '../../api'
import { router } from '../../router'

const loadAppFlags = (signal: AbortSignal) => loadFlags(api, signal)

export function AppProviders() {
  return (
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={api}>
        <SessionProvider>
          <FeatureFlagsProvider load={loadAppFlags}>
            <RouterProvider router={router} />
          </FeatureFlagsProvider>
        </SessionProvider>
      </ApiProvider>
    </QueryClientProvider>
  )
}
