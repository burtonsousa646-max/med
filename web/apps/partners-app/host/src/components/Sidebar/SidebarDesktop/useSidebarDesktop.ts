import { useCallback, type MouseEvent } from 'react'

import type { SidebarDesktopProps } from './SidebarDesktop.types'

/** Подключает обычный клик по разделу к роутеру кабинета. */
export function useSidebarDesktop(onNavigate: SidebarDesktopProps['onNavigate']) {
  const handleItemClick = useCallback(
    (event: MouseEvent) => {
      // При открытии в другой вкладке или без роутера браузер сам обработает ссылку.
      if (
        !onNavigate ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
      ) {
        return
      }

      const href = event.currentTarget.getAttribute('href')
      if (!href) return

      event.preventDefault()
      onNavigate(href)
    },
    [onNavigate],
  )

  return { handleItemClick }
}
