import type { ReactNode } from 'react'

export interface TopAppBarMobileProps {
  title: string
  isShowSidebarMobile: boolean
  onSidebarMobileOpen: () => void
  actions: ReactNode
}
