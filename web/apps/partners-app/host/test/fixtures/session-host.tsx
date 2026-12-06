import { SessionProvider } from '@platform/web-session-context'
import { createRoot } from 'react-dom/client'
import { RemoteBoundary } from '../../src/components/RemoteBoundary'
import { appStore, sessionStore } from '../../src/store'

const load = async () => {
  const remote = await import('session_fixture/Module')
  return { default: remote.Module }
}

const root = document.getElementById('root')
if (!root) throw new Error('Не найден корневой элемент')
createRoot(root).render(
  <SessionProvider
    appStore={appStore}
    store={sessionStore}
    actions={{ onAuthenticated: () => Promise.resolve() }}
  >
    <button
      type="button"
      onClick={() => {
        appStore.setState((state) => ({ ...state, user: { userId: 'user-1' } }))
      }}
    >
      Обновить пользователя
    </button>
    <RemoteBoundary load={load} />
  </SessionProvider>,
)
