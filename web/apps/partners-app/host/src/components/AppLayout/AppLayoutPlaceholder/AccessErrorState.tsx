import { Button, Title } from '@carnica/ui-kit'

import { messages } from './AppLayoutPlaceholder.messages'
import type { RetryStateProps } from './AppLayoutPlaceholder.types'

export function AccessErrorState({ onRetry }: RetryStateProps) {
  return (
    <>
      <Title titleTagName="h1" title={messages.error.title} align="center" />
      <Button onClick={onRetry}>Повторить</Button>
    </>
  )
}
