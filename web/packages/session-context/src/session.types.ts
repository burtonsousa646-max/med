import type { Client } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'
import type { ReactNode } from 'react'

export type SessionStatus =
  'checking' | 'anonymous' | 'authenticated' | 'refreshing' | 'signingOut' | 'error'

export interface SessionState {
  api: Client<paths>
  status: SessionStatus
}

export interface AppState {
  user: { userId: string } | null
}

export interface SessionStore<T = SessionState> {
  get: () => T
  subscribe: (listener: (state: T) => void) => { unsubscribe: () => void }
}

export interface SessionActions {
  onAuthenticated: () => Promise<void>
}

export interface SessionContextValue {
  store: SessionStore
  appStore: SessionStore<AppState>
  actions: SessionActions
}

export interface SessionProviderProps extends SessionContextValue {
  children: ReactNode
}
