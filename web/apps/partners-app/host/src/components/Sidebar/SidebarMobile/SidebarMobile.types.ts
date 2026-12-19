import type { SidebarDesktopProps } from '../SidebarDesktop'

export type SidebarMobileProps = Omit<SidebarDesktopProps, 'collapsed' | 'mobile'> & {
  onClose: () => void
}
