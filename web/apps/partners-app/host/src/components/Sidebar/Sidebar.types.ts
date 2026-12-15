import type { ReactNode } from 'react'

export interface SidebarProps {
  additional?: ReactNode
  collapsed?: boolean
  isShowMobile: boolean
  onMobileClose: () => void
}
