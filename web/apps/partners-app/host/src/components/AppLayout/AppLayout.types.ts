import type { AppLayoutPlaceholderProps } from './AppLayoutPlaceholder'

export type AppLayoutState =
  | { kind: 'leaving' }
  | {
      kind: 'ready'
      sidebarCollapsed: boolean
      isShowSidebarMobile: boolean
      onSidebarToggle: () => void
      onSidebarMobileOpen: () => void
      onSidebarMobileClose: () => void
    }
  | { kind: 'placeholder'; placeholder: AppLayoutPlaceholderProps }
