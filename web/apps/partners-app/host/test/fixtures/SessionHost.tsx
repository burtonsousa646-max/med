import { SessionProvider } from '@platform/web-session-context'
import { useSelector } from '@tanstack/react-store'
import { createRoot } from 'react-dom/client'
import { RemoteBoundary } from '../../src/components/RemoteBoundary'
import { appStore } from '../../src/store/appStore'
import { sessionStore } from '../../src/store/sessionStore'

const load = async () => {
  const remote = await import('session_fixture/Module')
  return { default: remote.Module }
}

/** Позволяет проверить, что удалённый модуль видит изменение пользователя в host. */
function SessionHost() {
  const user = useSelector(appStore, (state) => state.user)

  function handleUpdateUser() {
    appStore.setState((state) => ({ ...state, user: { userId: 'user-1' } }))
  }

  return (
    <SessionProvider
      user={user}
      store={sessionStore}
      actions={{ onAuthenticated: () => Promise.resolve() }}
    >
      <button type="button" onClick={handleUpdateUser}>
        Обновить пользователя
      </button>
      <RemoteBoundary load={load} />
    </SessionProvider>
  )
}

const root = document.getElementById('root')
if (!root) throw new Error('Не найден корневой элемент')

createRoot(root).render(<SessionHost />)
