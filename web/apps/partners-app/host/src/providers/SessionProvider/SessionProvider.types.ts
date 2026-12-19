import type { ReactNode } from 'react'

export interface SessionProviderProps {
  children: ReactNode
  navigateAfterLogin: (href: string) => Promise<void>
}
