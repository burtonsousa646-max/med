import { useEffect, useRef, type MouseEvent, type SyntheticEvent } from 'react'

import { wideScreen } from '../../../model/layout-breakpoint'
import type { SidebarMobileProps } from './SidebarMobile.types'

/** Управляет модальной панелью и её закрытием при навигации. */
export function useSidebarMobile(
  onClose: () => void,
  onNavigate: SidebarMobileProps['onNavigate'],
) {
  const drawerRef = useRef<HTMLDialogElement>(null)
  const restoreFocusRef = useRef(true)

  useEffect(() => {
    const drawer = drawerRef.current
    const trigger = document.activeElement
    drawer?.showModal()

    // Возвращаем фокус только при обычном закрытии мобильного меню.
    return () => {
      drawer?.close()
      if (
        restoreFocusRef.current &&
        !window.matchMedia(wideScreen).matches &&
        trigger instanceof HTMLElement &&
        trigger.isConnected
      ) {
        trigger.focus()
      }
    }
  }, [])

  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault()
    onClose()
  }

  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) onClose()
  }

  function handleNavigate(href: string) {
    restoreFocusRef.current = false
    onClose()
    onNavigate?.(href)
  }

  return { drawerRef, handleCancel, handleBackdropClick, handleNavigate }
}
