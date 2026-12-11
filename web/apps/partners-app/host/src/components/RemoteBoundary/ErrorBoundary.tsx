import { Component } from 'react'
import { RemoteError } from './RemoteError'
import type { ErrorBoundaryProps, ErrorBoundaryState } from './RemoteBoundary.types'

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { failed: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true }
  }

  override render() {
    if (!this.state.failed) return this.props.children
    const { onRetry, renderError } = this.props
    return renderError ? renderError(onRetry) : <RemoteError onRetry={onRetry} />
  }
}
