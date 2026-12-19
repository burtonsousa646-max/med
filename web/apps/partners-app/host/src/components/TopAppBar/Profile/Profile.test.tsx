import { ThemeProvider } from '@carnica/ui-kit'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { Profile } from './Profile'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
})

it('открывает профиль с клавиатуры и возвращает фокус при закрытии', async () => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.setAttribute('open', '')
    },
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.removeAttribute('open')
    },
  })

  render(
    <ThemeProvider>
      <Profile />
    </ThemeProvider>,
  )

  const trigger = screen.getByRole('button', { name: 'Открыть профиль' })
  trigger.focus()
  fireEvent.keyDown(trigger, { key: 'Enter' })
  expect(screen.getByRole('dialog', { name: 'Профиль' })).toBeTruthy()
  expect(trigger.getAttribute('aria-expanded')).toBe('true')

  fireEvent(
    screen.getByRole('dialog', { name: 'Профиль' }),
    new Event('cancel', { cancelable: true }),
  )
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: 'Профиль' })).toBeNull()
  })
  expect(document.activeElement).toBe(trigger)
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
})
