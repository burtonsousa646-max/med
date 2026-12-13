import type { ReactNode } from 'react'
import { FeatureFlagsProvider } from './FeatureFlagsProvider'

export interface FeatureFlagsTestProviderProps<Flags extends object> {
  flags: Partial<Record<keyof Flags & string, boolean>>
  children: ReactNode
}

/** Задаёт флаги в тестах и stories — без TanStack Query и сети. */
export function FeatureFlagsTestProvider<Flags extends object>({
  flags,
  children,
}: FeatureFlagsTestProviderProps<Flags>): ReactNode {
  return <FeatureFlagsProvider flags={flags}>{children}</FeatureFlagsProvider>
}
