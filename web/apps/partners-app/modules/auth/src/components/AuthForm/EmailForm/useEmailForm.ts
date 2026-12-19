import { useApi } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'
import { useMutation } from '@tanstack/react-query'
import { useRef, useState, type SubmitEvent } from 'react'
import { authenticateByEmail, type EmailAuthRequest } from '../../../api'
import type { EmailFormProps, EmailFormState } from './EmailForm.types'
import { isValidEmail } from './isValidEmail'

export function useEmailForm({ email, onCodeRequested }: EmailFormProps) {
  const api = useApi<paths>()
  const { mutateAsync } = useMutation({
    mutationFn: (body: EmailAuthRequest) => authenticateByEmail(api, body),
  })
  const [state, setState] = useState<EmailFormState>({
    email,
    touched: false,
    busy: false,
    error: '',
  })
  const pendingRef = useRef(false)
  const valid = isValidEmail(state.email)
  const invalidEmail = state.touched && !!state.email && !valid

  function handleEmailChange(value?: string) {
    setState((current) => ({ ...current, email: (value ?? '').trim(), error: '' }))
  }

  function handleEmailBlur() {
    setState((current) => ({ ...current, touched: true }))
  }

  async function request() {
    if (pendingRef.current) return
    pendingRef.current = true
    setState((current) => ({ ...current, busy: true, error: '' }))
    try {
      await mutateAsync({ email: state.email })
      onCodeRequested(state.email)
    } catch (error) {
      setState((current) => ({
        ...current,
        error:
          error instanceof Error
            ? error.message
            : 'Сервис временно недоступен. Попробуйте ещё раз.',
      }))
    } finally {
      pendingRef.current = false
      setState((current) => ({ ...current, busy: false }))
    }
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (valid) void request()
  }

  return { ...state, valid, invalidEmail, handleEmailChange, handleEmailBlur, handleSubmit }
}
