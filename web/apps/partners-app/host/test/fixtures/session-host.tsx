import { SessionProvider } from '@platform/web-session-context'
import { createRoot } from 'react-dom/client'
import { RemoteBoundary } from '../../src/components/RemoteBoundary'
import { sessionActions, sessionStore } from '../../src/store/session'

const load = async () => {
  const remote = await import('session_fixture/Module')
  return { default: remote.Module }
}

const root = document.getElementById('root')
if (!root) throw new Error('Не найден корневой элемент')
createRoot(root).render(
  <SessionProvider store={sessionStore} actions={sessionActions}>
    <button
      type="button"
      onClick={() => {
        sessionStore.setState((state) => ({ ...state, user: { userId: 'user-1' } }))
      }}
    >
      Обновить пользователя
    </button>
    <RemoteBoundary load={load} />
  </SessionProvider>,
)
