import { Button, Text, Title } from '@carnica/ui-kit'

import { messages } from './AppLayoutPlaceholder.messages'

export function DeniedState() {
  return (
    <>
      <Title titleTagName="h1" title={messages.denied.title} align="center" />
      <Text variant="body-medium" align="center">
        {messages.denied.description}
      </Text>
      <Button tagName="a" href="/app">
        В кабинет
      </Button>
    </>
  )
}
