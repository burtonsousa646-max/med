import type { Client } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'
import type { SessionState } from '@platform/web-session-context'
import type { Store } from '@tanstack/react-store'
import type { QueryClient } from '@tanstack/react-query'
import type { installSessionMiddleware } from '../../api'

import type { AppState } from '../../store'

export interface SessionDependencies {
  appStore: Store<AppState>
  api: Client<paths>
  queryClient: QueryClient
  store: Store<SessionState>
}

export interface SessionContext extends SessionDependencies {
  generation: number
  checkPromise: Promise<void> | undefined
  returnPath: string
  requests: ReturnType<typeof installSessionMiddleware>
}
