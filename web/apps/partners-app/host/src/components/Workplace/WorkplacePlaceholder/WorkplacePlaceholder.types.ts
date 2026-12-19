export interface WorkplacePlaceholderProps {
  state: 'loading' | 'error' | 'denied' | 'missing'
  onRetry?: () => void
}
