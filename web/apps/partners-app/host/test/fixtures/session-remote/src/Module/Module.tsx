import { useSession } from '@platform/web-session-context'

export function Module() {
  const { user } = useSession()
  return <p>Пользователь: {user?.userId ?? 'нет'}</p>
}
