import { SessionError } from '../SessionError'
import type { DashboardLayoutViewProps } from './DashboardLayout.types'

export function DashboardLayoutView({ status, user, onRetry, children }: DashboardLayoutViewProps) {
  const canShowDashboard =
    user !== null && (status === 'authenticated' || status === 'refreshing' || status === 'error')
  if (!canShowDashboard) {
    return (
      <main>
        {status === 'error' ? (
          <SessionError onRetry={onRetry} />
        ) : (
          <p role="status">Проверяем доступ…</p>
        )}
      </main>
    )
  }
  return (
    <>
      <aside aria-label="Навигация личного кабинета">
        <nav aria-label="Разделы" />
      </aside>
      <main>
        {status === 'error' && <SessionError onRetry={onRetry} />}
        {children}
      </main>
    </>
  )
}
