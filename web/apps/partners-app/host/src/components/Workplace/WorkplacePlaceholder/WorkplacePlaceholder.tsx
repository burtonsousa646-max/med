import { Flex } from '@carnica/layout'
import { Button, Spinner, Text, Title } from '@carnica/ui-kit'

import { messages } from './WorkplacePlaceholder.messages'
import type { WorkplacePlaceholderProps } from './WorkplacePlaceholder.types'

export function WorkplacePlaceholder({ state, onRetry }: WorkplacePlaceholderProps) {
  const message = messages[state]
  const isLoading = state === 'loading'
  const isError = state === 'error'

  return (
    <Flex
      role={(isError && 'alert') || 'status'}
      direction="column"
      align="center"
      justify="center"
      grow={1}
      gap={(isLoading && 8) || 12}
    >
      {isLoading && (
        <>
          <Spinner aria-hidden="true" />
          <Text variant="body-medium">{message.title}</Text>
        </>
      )}
      {!isLoading && <Title titleTagName="h1" title={message.title} align="center" />}
      {'description' in message && (
        <>
          <Text variant="body-medium" align="center">
            {message.description}
          </Text>
          <Button tagName="a" href="/app">
            В кабинет
          </Button>
        </>
      )}
      {isError && <Button onClick={onRetry}>Повторить</Button>}
    </Flex>
  )
}
