import { useState } from 'react'

import { findSection } from '../../model/sections'
import type { AppLayoutState } from './AppLayout.types'
import { useAppAccess } from './useAppAccess'

/**
 * Выбирает каркас или заглушку по состоянию доступа и хранит состояние Sidebar.
 */
export function useAppLayout(): AppLayoutState {
  const { status, userId, pathname, isLeaving, access, isFetching, onRetrySession, onRetryAccess } =
    useAppAccess()
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)

  function handleSidebarToggle() {
    setSidebarCollapsed((value) => !value)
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
  if (isFetching || !access || access.status === 'loading')
    return { kind: 'placeholder', placeholder: { state: 'loading' } }

  if (access.status === 'error') {
    return {
      kind: 'placeholder',
      placeholder: { state: 'error', onRetry: onRetryAccess },
    }
  }

  return {
    kind: 'ready',
    sidebarCollapsed,
    onSidebarToggle: handleSidebarToggle,
  }
}
