import { Flex } from '@carnica/layout'
import * as styles from './AuthForm.css'
import { CodeForm } from './CodeForm'
import { EmailForm } from './EmailForm'
import { useAuthForm } from './useAuthForm'

export function AuthForm() {
  const form = useAuthForm()

  return (
    <Flex tagName="section" direction="column" gap={24} className={styles.root}>
      <Flex
        tagName="ol"
        gap={6}
        className={styles.progress}
        aria-label={`шаг ${form.isEmailStep ? 1 : 2} из 2`}
      >
        <li className={`${styles.step} ${styles.active}`} />
        <li className={`${styles.step} ${form.isEmailStep ? '' : styles.active}`} />
      </Flex>
      {form.isEmailStep ? (
        <EmailForm email={form.email} onCodeRequested={form.handleCodeRequested} />
      ) : (
        <CodeForm email={form.email} onChangeEmail={form.handleChangeEmail} />
      )}
    </Flex>
  )
}
