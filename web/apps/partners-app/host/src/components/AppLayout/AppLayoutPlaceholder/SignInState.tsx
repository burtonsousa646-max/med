import { Button, Title } from '@carnica/ui-kit'

import { messages } from './AppLayoutPlaceholder.messages'

export function SignInState() {
  return (
    <>
      <Title titleTagName="h1" title={messages.anonymous.title} align="center" />
      <Button tagName="a" href="/app/auth">
        Войти
      </Button>
    </>
  )
}
