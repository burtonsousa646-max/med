import { useState } from 'react'

import { findSection } from '../../modules/sections'
import type { AppLayoutState } from './AppLayout.types'
import { useAppAccess } from './useAppAccess'

/**
 * Выбирает каркас или заглушку по состоянию доступа и хранит состояние Sidebar.
 */
export function useAppLayout(): AppLayoutState {
  const {
    status,
    userId,
    pathname,
    isLeaving,
    access,
    isFetching,
    isAccessError,
    onRetrySession,
    onRetryAccess,
  } = useAppAccess()
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [isShowSidebarMobile, setIsShowSidebarMobile] = useState(false)

  function handleSidebarToggle() {
    setSidebarCollapsed((value) => !value)
  }

  function handleSidebarMobileOpen() {
    setIsShowSidebarMobile(true)
  }

  function handleSidebarMobileClose() {
    setIsShowSidebarMobile(false)
  }

  if (isLeaving) return { kind: 'leaving' }

  if (status === 'checking') return { kind: 'placeholder', placeholder: { state: 'loading' } }

  if (!userId) {
    if (status === 'error') {
      return {
        kind: 'placeholder',
        placeholder: { state: 'session-error', onRetry: onRetrySession },
      }
    }
    return {
      kind: 'placeholder',
      placeholder: { state: (findSection(pathname) && 'anonymous') || 'missing' },
    }
  }

  // В кеше могут быть права из предыдущего ответа, пока выполняется новый запрос.
  if (isFetching) return { kind: 'placeholder', placeholder: { state: 'loading' } }

  if (isAccessError) {
    return {
      kind: 'placeholder',
      placeholder: { state: 'error', onRetry: onRetryAccess },
    }
  }

  if (!access) return { kind: 'placeholder', placeholder: { state: 'loading' } }

  return {
    kind: 'ready',
    sidebarCollapsed,
    isShowSidebarMobile,
    onSidebarToggle: handleSidebarToggle,
    onSidebarMobileOpen: handleSidebarMobileOpen,
    onSidebarMobileClose: handleSidebarMobileClose,
  }
}
