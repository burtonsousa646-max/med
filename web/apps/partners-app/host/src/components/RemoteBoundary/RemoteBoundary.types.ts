import type { ComponentType, ReactNode } from 'react'

export type RemoteLoader = () => Promise<{ default: ComponentType }>

export interface RemoteBoundaryProps {
  load: RemoteLoader
  loading?: ReactNode
  renderError?: (onRetry: () => void) => ReactNode
}

export interface RemoteErrorProps {
  onRetry: () => void
}

export interface ErrorBoundaryProps extends RemoteErrorProps {
  children: ReactNode
  renderError?: (onRetry: () => void) => ReactNode
}

export interface ErrorBoundaryState {
  failed: boolean
}
