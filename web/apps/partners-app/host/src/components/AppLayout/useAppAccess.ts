import { useSession } from '@platform/web-session-context'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useSelector } from '@tanstack/react-store'
import { useEffect } from 'react'

import { api } from '../../api'
import { loadAppAccess } from '../../api/partnerAccess'
import { useAppPathname } from '../../hooks/useAppPathname'
import { useSessionOperations } from '../../hooks/session'
import { appStore } from '../../store'
import { withAppAccess } from '../../store/appStore'

/**
 * Управляет входом и повторной проверкой сессии. Загружает права и флаги
 * пользователя в общее хранилище для меню и Workplace.
 */
export function useAppAccess() {
  const { status, user } = useSession()
  const { checkSession } = useSessionOperations()
  const pathname = useAppPathname()
  const navigate = useNavigate()
  const userId = user?.userId
  const accessUserId = (status !== 'checking' && status !== 'signingOut' && userId) || undefined
  const isRoot = pathname === '/app' || pathname === '/app/'
  // Прямая ссылка на раздел остаётся в адресной строке, пока гостю предлагают войти.
  const redirectToAuth = status === 'anonymous' && isRoot
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ['app-access', accessUserId],
    enabled: accessUserId !== undefined,
    queryFn: ({ signal }) => loadAppAccess(api, signal),
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const access = useSelector(appStore, (state) => state.access)

  useEffect(() => {
    if (redirectToAuth) void navigate({ to: '/auth', replace: true })
  }, [navigate, redirectToAuth])

  useEffect(() => {
    appStore.setState((state) => {
      // Ответ запроса может прийти после смены пользователя или выхода из кабинета.
      if (!accessUserId || state.user?.userId !== accessUserId) return state
      return withAppAccess(state, {
        owner: accessUserId,
        status: isError ? 'error' : data ? 'ready' : 'loading',
        permissions: data?.permissions ?? [],
        flags: data?.flags ?? {},
        ...(data && { role: data.role }),
        // Сохраняем запреты, полученные при обращении к отдельным разделам.
        deniedSections: state.access?.owner === accessUserId ? state.access.deniedSections : [],
      })
    })
  }, [data, isError, accessUserId])

  function handleSessionRetry() {
    void checkSession().catch(() => undefined)
  }

  function handleAccessRetry() {
    void refetch()
  }

  return {
    status,
    userId,
    pathname,
    isLeaving: status === 'signingOut' || redirectToAuth,
    access: access?.owner === accessUserId ? access : undefined,
    isFetching,
    onRetrySession: handleSessionRetry,
    onRetryAccess: handleAccessRetry,
  }
}
