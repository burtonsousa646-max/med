import type { Client } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'
import type { QueryClient } from '@tanstack/react-query'

export interface SessionApiCallbacks {
  getGeneration: () => number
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

export interface RequestSnapshot {
  request: Request | null
  generation: number
  refreshVersion: number
}
