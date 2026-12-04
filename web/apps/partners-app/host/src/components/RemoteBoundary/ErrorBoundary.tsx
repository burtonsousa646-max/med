import { Component } from 'react'
import { RemoteError } from './RemoteError'
import type { ErrorBoundaryProps, ErrorBoundaryState } from './RemoteBoundary.types'

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { failed: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true }
  }

  override render() {
    return this.state.failed ? <RemoteError onRetry={this.props.onRetry} /> : this.props.children
  }
}
