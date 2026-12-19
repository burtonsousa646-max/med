import { isApiRequestError, useApi } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'
import { useSession } from '@platform/web-session-context'
import { useMutation } from '@tanstack/react-query'
import { useRef, useState, type SubmitEvent } from 'react'
import { authenticateByEmail, type EmailAuthRequest } from '../../../api'
import type { CodeFormProps, CodeFormState } from './CodeForm.types'

export function useCodeForm({ email }: CodeFormProps) {
  const api = useApi<paths>()
  const { onAuthenticated } = useSession()
  const { mutateAsync } = useMutation({
    mutationFn: (body: EmailAuthRequest) => authenticateByEmail(api, body),
  })
  const confirmedRef = useRef(false)
  const [state, setState] = useState<CodeFormState>({
    code: '',
    busy: false,
    error: '',
    resent: false,
  })
  const pendingRef = useRef(false)
  const valid = /^\d{6}$/.test(state.code)

  function handleCodeChange(value?: string) {
    setState((current) => ({
      ...current,
      code: (value ?? '').replace(/[^\d_]/g, '').slice(0, 6),
      error: '',
      resent: false,
    }))
  }

  async function run(resend: boolean) {
    // Блокируем повторное нажатие до обновления состояния кнопок.
    if (pendingRef.current) return
    pendingRef.current = true
    setState((current) => ({ ...current, busy: true, error: '', resent: false }))
    try {
      if (resend) {
        confirmedRef.current = false
        await mutateAsync({ email })
        setState((current) => ({ ...current, code: '', resent: true }))
      } else {
        // После 204 код уже погашен: при ошибке повторяем только проверку профиля.
        if (!confirmedRef.current) {
          await mutateAsync({ email, code: state.code })
          confirmedRef.current = true
        }
        try {
          await onAuthenticated()
        } catch (error) {
          throw new Error(
            isApiRequestError(error)
              ? error.message
              : 'Не удалось проверить профиль. Попробуйте ещё раз.',
            { cause: error },
          )
        }
      }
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
    if (valid) void run(false)
  }

  function handleResendCode() {
    void run(true)
  }

  return { ...state, valid, handleCodeChange, handleSubmit, handleResendCode }
}
