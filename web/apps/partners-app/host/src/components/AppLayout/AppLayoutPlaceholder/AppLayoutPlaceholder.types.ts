export interface RetryStateProps {
  onRetry?: () => void
}

export interface AppLayoutPlaceholderProps extends RetryStateProps {
  state: 'loading' | 'error' | 'session-error' | 'missing' | 'anonymous'
}
