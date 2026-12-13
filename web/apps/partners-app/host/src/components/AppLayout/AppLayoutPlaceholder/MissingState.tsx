import { Button, Text, Title } from '@carnica/ui-kit'

import { messages } from './AppLayoutPlaceholder.messages'

export function MissingState() {
  return (
    <>
      <Title titleTagName="h1" title={messages.missing.title} align="center" />
      <Text variant="body-medium" align="center">
        {messages.missing.description}
      </Text>
      <Button tagName="a" href="/app">
        В кабинет
      </Button>
    </>
  )
}
