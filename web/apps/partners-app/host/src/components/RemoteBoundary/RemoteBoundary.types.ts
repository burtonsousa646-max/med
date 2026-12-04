import type { ComponentType, ReactNode } from 'react'

export type RemoteLoader = () => Promise<{ default: ComponentType }>

export interface RemoteBoundaryProps {
  load: RemoteLoader
}

export interface RemoteErrorProps {
  onRetry: () => void
}

export interface ErrorBoundaryProps extends RemoteErrorProps {
  children: ReactNode
}

export interface ErrorBoundaryState {
  failed: boolean
}
