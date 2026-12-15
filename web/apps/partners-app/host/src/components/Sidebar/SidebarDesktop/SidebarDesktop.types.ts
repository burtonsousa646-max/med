import type { ReactNode } from 'react'
import type { SectionMetadata } from '../../../model/sections.types'

export interface SidebarDesktopProps {
  items: readonly SectionMetadata[]
  active?: string
  additional?: ReactNode
  collapsed?: boolean
  mobile?: boolean
  onNavigate?: (href: string) => void
}
