import type { SessionStatus } from '@platform/web-session-context'
import type { ReactNode } from 'react'

export interface DashboardLayoutViewProps {
  status: SessionStatus
  user: { userId: string } | null
  onRetry: () => void
  children: ReactNode
}
