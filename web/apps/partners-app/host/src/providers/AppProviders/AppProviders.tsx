import { ThemeProvider } from '@carnica/ui-kit'
import { ApiProvider } from '@platform/api-client'
import { FeatureFlagsProvider } from '@platform/web-feature-flags'
import { QueryClientProvider } from '@tanstack/react-query'
import { useSelector } from '@tanstack/react-store'

import { api, queryClient } from '../../api'
import { appStore } from '../../store/appStore'
import { navigateAfterLogin, RouterProvider } from '../RouterProvider'
import { SessionProvider } from '../SessionProvider'
import { getInitialTheme, getUserFlags } from './AppProviders.utils'

export function AppProviders() {
  const flags = useSelector(appStore, getUserFlags)

  return (
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={api}>
        <SessionProvider navigateAfterLogin={navigateAfterLogin}>
          <FeatureFlagsProvider flags={flags}>
            <ThemeProvider initialTheme={getInitialTheme()}>
              <RouterProvider />
            </ThemeProvider>
          </FeatureFlagsProvider>
        </SessionProvider>
      </ApiProvider>
    </QueryClientProvider>
  )
}
