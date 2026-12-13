import { useSession } from '@platform/web-session-context'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useSelector } from '@tanstack/react-store'
import { useEffect } from 'react'

import { api, fetchFeatureFlags, fetchUserAccess } from '../../api'
import { useAppPathname } from '../../hooks/useAppPathname'
import { allowedBinding, sections } from '../../model/sections'
import type { AppAccess } from '../../model/sections.types'
import { checkSession } from '../../model/session'
import { appStore } from '../../store/appStore'

/**
 * Управляет входом и повторной проверкой сессии. Загружает права и флаги
 * пользователя в общее хранилище для меню и Workplace.
 */
export function useAppAccess() {
  const { status, user } = useSession()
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
    queryFn: async ({ signal }) => {
      // Формируем меню только после того, как подтверждены и права, и флаги.
      const [access, flags] = await Promise.all([
        fetchUserAccess(api, signal),
        fetchFeatureFlags(api, signal),
      ])
      return { role: access.role, permissions: access.permissions, flags }
    },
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
    if (!accessUserId || !data || isFetching || isError) return
    const state = appStore.get()
    // Ответ запроса может прийти после смены пользователя или выхода из кабинета.
    if (state.user?.userId !== accessUserId) return
    const nextAccess: AppAccess = {
      owner: accessUserId,
      role: data.role,
      permissions: data.permissions,
      flags: data.flags,
      // Сохраняем запреты, полученные при обращении к отдельным разделам.
      deniedSections: state.access?.owner === accessUserId ? state.access.deniedSections : [],
    }
    const sidebarMenu = sections.filter((entry) => allowedBinding(entry, nextAccess))
    appStore.setState((current) => ({ ...current, access: nextAccess, sidebarMenu }))
  }, [data, isFetching, isError, accessUserId])

  function handleSessionRetry() {
    // При повторном сбое состояние сессии снова включает заглушку ошибки.
    void checkSession().catch(() => undefined)
  }

  function handleAccessRetry() {
    // Сессия уже подтверждена, повторяем только запросы прав и флагов.
    void refetch()
  }

  return {
    status,
    userId,
    pathname,
    isLeaving: status === 'signingOut' || redirectToAuth,
    access: access?.owner === accessUserId ? access : null,
    isFetching,
    isAccessError: isError,
    onRetrySession: handleSessionRetry,
    onRetryAccess: handleAccessRetry,
  }
}
