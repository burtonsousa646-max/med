import { Flex } from '@carnica/layout'
import { Button, Input, Text, Title } from '@carnica/ui-kit'
import * as formStyles from '../AuthForm.css'
import type { EmailFormProps } from './EmailForm.types'
import { useEmailForm } from './useEmailForm'
import * as styles from './EmailForm.css'

export function EmailForm(props: EmailFormProps) {
  const {
    email,
    busy,
    valid,
    invalidEmail,
    error,
    handleEmailChange,
    handleEmailBlur,
    handleSubmit,
  } = useEmailForm(props)
  return (
    <Flex tagName="form" direction="column" gap={20} onSubmit={handleSubmit} noValidate>
      <Title
        className={formStyles.title}
        title="вход в кабинет"
        titleTagName="h1"
        align="left"
        size="l"
      />
      <Text size={16} lineHeight="24px" weight="regular" color="secondary">
        Пришлём одноразовый код на вашу рабочую почту.
      </Text>
      <Input
        className={styles.input}
        label="рабочая почта"
        aria-label="рабочая почта"
        type="email"
        autoComplete="email"
        autoFocus
        required
        maxLength={254}
        value={email}
        disabled={busy}
        error={invalidEmail && 'Введите почту в формате name@company.ru.'}
        onBlur={handleEmailBlur}
        onChange={handleEmailChange}
      />
      {error && (
        <Flex role="alert">
          <Text variant="body-small" color="error">
            {error}
          </Text>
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
        {busy ? 'Подождите…' : 'получить код'}
      </Button>
    </Flex>
  )
}
