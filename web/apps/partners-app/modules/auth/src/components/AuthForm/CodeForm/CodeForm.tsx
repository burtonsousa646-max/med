import { Flex } from '@carnica/layout'
import { Button, Input, Text, Title } from '@carnica/ui-kit'
import type { CodeFormProps } from './CodeForm.types'
import { useCodeForm } from './useCodeForm'

export function CodeForm(props: CodeFormProps) {
  const { email, onChangeEmail } = props
  const { code, busy, valid, error, resent, handleCodeChange, handleResendCode, handleSubmit } =
    useCodeForm(props)
  return (
    <Flex tagName="form" direction="column" gap={20} onSubmit={handleSubmit} noValidate>
      <Title title="проверьте почту" titleTagName="h1" align="left" size="l" />
      <Text variant="body-large" color="secondary">
        Отправили код на {email}. Он действует 10 минут.
      </Text>
      <Input
        label="код из письма"
        aria-label="код из письма"
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        maxLength={6}
        value={code}
        disabled={busy}
        error={error}
        wrapperProps={{ role: error ? 'alert' : undefined }}
        onChange={handleCodeChange}
      />
      {resent && (
        <Flex role="status">
          <Text variant="body-small">Код отправлен повторно.</Text>
        </Flex>
      )}
      <Button
        type="submit"
        view="primary"
        size="l"
        width="full"
        disabled={!valid || busy}
        loading={busy}
      >
        {busy ? 'Подождите…' : 'подтвердить'}
      </Button>
      <Flex wrap gap={12}>
        <Button type="button" view="secondary" disabled={busy} onClick={handleResendCode}>
          Получить код повторно
        </Button>
        <Button type="button" view="tertiary" disabled={busy} onClick={onChangeEmail}>
          Изменить почту
        </Button>
      </Flex>
    </Flex>
  )
}
