import { Store, useSelector } from '@tanstack/react-store'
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
      status: 'checking',
    }
    const appStore = new Store<{ user: { userId: string } | null }>({ user: null })
    const listeners = new Set<(value: SessionState) => void>()
    const store = {
      get: () => state,
      subscribe: (listener: (value: SessionState) => void) => {
        listeners.add(listener)
        return { unsubscribe: () => listeners.delete(listener) }
      },
    }
    const onAuthenticated = vi.fn().mockResolvedValue(undefined)

    function Host() {
      const user = useSelector(appStore, (app) => app.user)

      return (
        <SessionProvider user={user} store={store} actions={{ onAuthenticated }}>
          <Consumer />
        </SessionProvider>
      )
    }

    render(<Host />)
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
