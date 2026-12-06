import { useSession } from '@platform/web-session-context'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { useEffect, type ComponentType } from 'react'
import { SessionError } from '../../components/SessionError'
import { useSessionOperations } from '../../hooks/session'

export function withAuth<T extends object>(Component: ComponentType<T>) {
  return function WithAuth(props: T) {
    const { status, user } = useSession()
    const { checkSession, rememberReturnPath } = useSessionOperations()
    const navigate = useNavigate()
    const href = useLocation({ select: (location) => location.href })

    useEffect(() => {
      if (status === 'anonymous') {
        rememberReturnPath(href)
        void navigate({ to: '/auth', replace: true })
      }
    }, [status, href, navigate, rememberReturnPath])

    if (status === 'anonymous' || status === 'signingOut') return null
    if (status === 'checking') return <p role="status">Проверяем доступ…</p>
    return (
      <>
        {status === 'error' && (
          <SessionError onRetry={() => void checkSession().catch(() => undefined)} />
        )}
        {user && <Component {...props} />}
      </>
    )
  }
}
