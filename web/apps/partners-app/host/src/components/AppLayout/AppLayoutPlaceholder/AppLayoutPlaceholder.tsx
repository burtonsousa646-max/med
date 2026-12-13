import { Flex } from '@carnica/layout'
import type { ComponentType } from 'react'

import { AccessErrorState } from './AccessErrorState'
import { placeholder } from './AppLayoutPlaceholder.css'
import type { AppLayoutPlaceholderProps, RetryStateProps } from './AppLayoutPlaceholder.types'
import { DeniedState } from './DeniedState'
import { LoadingState } from './LoadingState'
import { MissingState } from './MissingState'
import { SessionErrorState } from './SessionErrorState'
import { SignInState } from './SignInState'

const emptyStateComponents = {
  loading: LoadingState,
  error: AccessErrorState,
  'session-error': SessionErrorState,
  denied: DeniedState,
  missing: MissingState,
  anonymous: SignInState,
} satisfies Record<AppLayoutPlaceholderProps['state'], ComponentType<RetryStateProps>>

export function AppLayoutPlaceholder({ state, onRetry, fullPage }: AppLayoutPlaceholderProps) {
  const EmptyState = emptyStateComponents[state]
  const error = state === 'error' || state === 'session-error'

  return (
    <Flex
      tagName={(fullPage && 'main') || 'div'}
      role={(error && 'alert') || 'status'}
      className={(fullPage && placeholder) || undefined}
      direction="column"
      align="center"
      justify="center"
      grow={1}
      gap={(state === 'loading' && 8) || 12}
    >
      <EmptyState onRetry={onRetry} />
    </Flex>
  )
}
