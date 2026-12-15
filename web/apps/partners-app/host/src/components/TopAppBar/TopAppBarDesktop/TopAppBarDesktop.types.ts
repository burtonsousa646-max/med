import type { ReactNode } from 'react'

export interface TopAppBarDesktopProps {
  title: string
  sidebarCollapsed: boolean
  onSidebarToggle: () => void
  actions: ReactNode
}
