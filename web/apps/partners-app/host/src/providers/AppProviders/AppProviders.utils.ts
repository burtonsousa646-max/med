import type { AppState } from '../../store/appStore'

const guestFlags = {}

/** Восстанавливает выбранную тему при запуске приложения. */
export function getInitialTheme() {
  try {
    if (localStorage.getItem('partners-app-theme') === 'dark') return 'dark'
  } catch {
    // При недоступном хранилище используется светлая тема.
  }

  return 'light'
}

/** Возвращает флаги, если они принадлежат текущему пользователю. */
export function getUserFlags({ user, access }: AppState) {
  if (access && access.owner === user?.userId) return access.flags

  return guestFlags
}
