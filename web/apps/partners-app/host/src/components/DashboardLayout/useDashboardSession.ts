import { useSession } from '@platform/web-session-context'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useSessionOperations } from '../../hooks/session'

export function useDashboardSession() {
  const { status, user } = useSession()
  const { checkSession, rememberReturnPath } = useSessionOperations()
  const navigate = useNavigate()
  const href = useLocation({ select: (location) => location.href })

  useEffect(() => {
    if (status === 'anonymous') {
      rememberReturnPath(href)
      void navigate({ to: '/auth', replace: true })
    }
  }, [status, href, navigate, checkSession, rememberReturnPath])

  const retry = () => {
    void checkSession().catch(() => undefined)
  }
  return { status, user, retry }
}
