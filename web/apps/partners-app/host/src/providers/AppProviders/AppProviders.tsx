import { ThemeProvider } from '@carnica/ui-kit'
import { ApiProvider } from '@platform/api-client'
import { FeatureFlagsValuesProvider } from '@platform/web-feature-flags'
import { QueryClientProvider } from '@tanstack/react-query'
import { useSelector } from '@tanstack/react-store'

import { api, queryClient } from '../../api'
import { appStore } from '../../store'
import { navigateAfterLogin, RouterProvider } from '../RouterProvider'
import { SessionProvider } from '../SessionProvider'

const guestFlags = {}

export function AppProviders() {
  const flags = useSelector(appStore, ({ user, access }) => {
    // Используем загруженные флаги только для пользователя, которому они принадлежат.
    if (access?.status === 'ready' && access.owner === user?.userId) return access.flags
    return guestFlags
  })

  return (
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={api}>
        <SessionProvider navigateAfterLogin={navigateAfterLogin}>
          <FeatureFlagsValuesProvider flags={flags}>
            <ThemeProvider>
              <RouterProvider />
            </ThemeProvider>
          </FeatureFlagsValuesProvider>
        </SessionProvider>
      </ApiProvider>
    </QueryClientProvider>
  )
}
