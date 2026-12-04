import { Store } from '@tanstack/react-store'
import type { AppState } from './index'
import type { Client } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { SessionProvider, useSession, type SessionState } from './index'

function Consumer() {
  const session = useSession()
  return (
    <button onClick={() => void session.onAuthenticated()}>
      {session.user?.userId ?? session.status}
    </button>
  )
}

describe('контекст сессии', () => {
  it('передаёт изменения store и действие из host потребителю', async () => {
    let state: SessionState = {
      api: {} as Client<paths>,
      status: 'checking',
    }
    const appStore = new Store<AppState>({ user: null })
    const listeners = new Set<(value: SessionState) => void>()
    const store = {
      get: () => state,
      subscribe: (listener: (value: SessionState) => void) => {
        listeners.add(listener)
        return { unsubscribe: () => listeners.delete(listener) }
      },
    }
    const onAuthenticated = vi.fn().mockResolvedValue(undefined)
    render(
      <SessionProvider appStore={appStore} store={store} actions={{ onAuthenticated }}>
        <Consumer />
      </SessionProvider>,
    )
    expect(screen.getByRole('button', { name: 'checking' })).toBeInTheDocument()
    act(() => {
      state = { ...state, status: 'authenticated' }
      appStore.setState(() => ({ user: { userId: 'user-1' } }))
      for (const listener of listeners) listener(state)
    })
    await userEvent.click(screen.getByRole('button', { name: 'user-1' }))
    expect(onAuthenticated).toHaveBeenCalledOnce()
  })
})
