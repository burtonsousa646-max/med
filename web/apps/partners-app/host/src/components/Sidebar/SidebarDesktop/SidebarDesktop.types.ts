import type { ReactNode } from 'react'
import type { SectionMetadata } from '../../../modules/sections'

export interface SidebarDesktopProps {
  items: readonly SectionMetadata[]
  active?: string
  additional?: ReactNode
  collapsed?: boolean
  mobile?: boolean
  onNavigate?: (href: string) => void
}
