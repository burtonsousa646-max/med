import { Button, Text, Title } from '@carnica/ui-kit'

import { messages } from './AppLayoutPlaceholder.messages'
import type { RetryStateProps } from './AppLayoutPlaceholder.types'

export function SessionErrorState({ onRetry }: RetryStateProps) {
  const { title, description } = messages['session-error']

  return (
    <>
      <Title titleTagName="h1" title={title} align="center" />
      <Text variant="body-medium" align="center">
        {description}
      </Text>
      <Button onClick={onRetry}>Повторить</Button>
    </>
  )
}
