import type { ReactNode } from 'react'

export type SessionStatus =
  'checking' | 'anonymous' | 'authenticated' | 'refreshing' | 'signingOut' | 'error'

export interface SessionState {
  status: SessionStatus
}

export interface SessionUser {
  userId: string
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
  user: SessionUser | null
  actions: SessionActions
}

export interface SessionProviderProps extends SessionContextValue {
  children: ReactNode
}
