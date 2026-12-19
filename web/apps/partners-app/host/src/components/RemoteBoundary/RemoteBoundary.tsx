import { createElement, Suspense } from 'react'
import { ErrorBoundary } from './ErrorBoundary'
import { RemoteLoading } from './RemoteLoading'
import type { RemoteBoundaryProps } from './RemoteBoundary.types'
import { useRemote } from './useRemote'

export function RemoteBoundary({ load, loading, renderError }: RemoteBoundaryProps) {
  const { Remote, attempt, retry } = useRemote(load)
  return (
    <ErrorBoundary key={attempt} onRetry={retry} renderError={renderError}>
      <Suspense fallback={loading ?? <RemoteLoading />}>{createElement(Remote)}</Suspense>
    </ErrorBoundary>
  )
}
