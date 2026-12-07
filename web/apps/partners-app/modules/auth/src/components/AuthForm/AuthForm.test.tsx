import { ThemeProvider } from '@carnica/ui-kit'
import { ApiProvider, type Client } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'
import { SessionProvider, type SessionState } from '@platform/web-session-context'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Store } from '@tanstack/react-store'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AuthForm } from './AuthForm'

function renderForm(post: ReturnType<typeof vi.fn>) {
  const api = { POST: post } as unknown as Client<paths>
  const sessionStore = new Store<SessionState>({ api, status: 'anonymous' })
  const appStore = new Store<{ user: { userId: string } | null }>({ user: null })
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const onAuthenticated = vi.fn().mockResolvedValue(undefined)
  render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ApiProvider client={api}>
          <SessionProvider store={sessionStore} appStore={appStore} actions={{ onAuthenticated }}>
            <AuthForm />
          </SessionProvider>
        </ApiProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  )
  return { onAuthenticated }
}

function success(status: 202 | 204) {
  return { response: new Response(null, { status }) }
}

describe('Вход по email', () => {
  it('R1.1 и R2.1: запрашивает письмо, подтверждает код и передаёт управление host', async () => {
    const user = userEvent.setup()
    const post = vi.fn().mockResolvedValueOnce(success(202)).mockResolvedValueOnce(success(204))
    const { onAuthenticated } = renderForm(post)
    const submit = screen.getByRole('button', { name: 'получить код' })
    expect(submit).toBeDisabled()
    await user.type(screen.getByRole('textbox', { name: 'рабочая почта' }), 'user@example.test')
    await user.click(submit)
    expect(post).toHaveBeenCalledWith('/v1/auth/email', { body: { email: 'user@example.test' } })
    await user.type(await screen.findByRole('spinbutton', { name: 'Поле для ввода кода номер 1' }), '123456')
    await user.click(screen.getByRole('button', { name: 'подтвердить' }))
    expect(post).toHaveBeenLastCalledWith('/v1/auth/email', {
      body: { email: 'user@example.test', code: '123456' },
    })
    expect(onAuthenticated).toHaveBeenCalledOnce()
  })

  it('R1.3: показывает ошибку ограничения отправки', async () => {
    const user = userEvent.setup()
    const post = vi.fn().mockResolvedValue({
      response: new Response(null, { status: 429 }),
      error: { code: 'rate_limit_exceeded', message: 'Слишком много запросов' },
    })
    renderForm(post)
    await user.type(screen.getByRole('textbox', { name: 'рабочая почта' }), 'user@example.test')
    await user.click(screen.getByRole('button', { name: 'получить код' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Слишком много запросов')
  })

  it('R1.2: оставляет форму открытой при неверном коде и позволяет запросить письмо повторно', async () => {
    const user = userEvent.setup()
    const post = vi
      .fn()
      .mockResolvedValueOnce(success(202))
      .mockResolvedValueOnce({
        response: new Response(null, { status: 401 }),
        error: { code: 'invalid_code', message: 'Неверный или истёкший код' },
      })
      .mockResolvedValueOnce(success(202))
    renderForm(post)
    await user.type(screen.getByRole('textbox', { name: 'рабочая почта' }), 'user@example.test')
    await user.click(screen.getByRole('button', { name: 'получить код' }))
    await user.type(await screen.findByRole('spinbutton', { name: 'Поле для ввода кода номер 1' }), '123456')
    await user.click(screen.getByRole('button', { name: 'подтвердить' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Неверный или истёкший код')
    await user.click(screen.getByRole('button', { name: 'Получить код повторно' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Код отправлен повторно')
    expect(post).toHaveBeenCalledTimes(3)
    await user.click(screen.getByRole('button', { name: 'Изменить почту' }))
    expect(screen.getByRole('textbox', { name: 'рабочая почта' })).toHaveValue('user@example.test')
  })

  it('R2.1: повторяет проверку профиля без повторной отправки использованного кода', async () => {
    const user = userEvent.setup()
    const post = vi.fn().mockResolvedValueOnce(success(202)).mockResolvedValueOnce(success(204))
    const { onAuthenticated } = renderForm(post)
    onAuthenticated.mockRejectedValueOnce(new Error('Ошибка сети')).mockResolvedValueOnce(undefined)
    await user.type(screen.getByRole('textbox', { name: 'рабочая почта' }), 'user@example.test')
    await user.click(screen.getByRole('button', { name: 'получить код' }))
    await user.type(await screen.findByRole('spinbutton', { name: 'Поле для ввода кода номер 1' }), '123456')
    await user.click(screen.getByRole('button', { name: 'подтвердить' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось проверить профиль')
    await user.click(screen.getByRole('button', { name: 'подтвердить' }))
    expect(onAuthenticated).toHaveBeenCalledTimes(2)
    expect(post).toHaveBeenCalledTimes(2)
  })
})
