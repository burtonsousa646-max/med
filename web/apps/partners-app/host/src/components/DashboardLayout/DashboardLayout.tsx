import { Outlet } from '@tanstack/react-router'
import { DashboardLayoutView } from './DashboardLayoutView'
import { useDashboardSession } from './useDashboardSession'

export function DashboardLayout() {
  const { status, user, retry } = useDashboardSession()
  return (
    <DashboardLayoutView status={status} user={user} onRetry={retry}>
      <Outlet />
    </DashboardLayoutView>
  )
}
