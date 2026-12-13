import type { AppLayoutPlaceholderProps } from './AppLayoutPlaceholder'

export type AppLayoutState =
  | { kind: 'leaving' }
  | { kind: 'ready'; sidebarCollapsed: boolean; onSidebarToggle: () => void }
  | { kind: 'placeholder'; placeholder: AppLayoutPlaceholderProps }
