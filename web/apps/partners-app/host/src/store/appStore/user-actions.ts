import { appStore, initialAppState } from './app-store'
import type { User } from './users'

/** Возвращает текущего пользователя из общего store приложения. */
export function getUser() {
  return appStore.get().user
}

/** Сохраняет пользователя, очищая права предыдущей учётной записи. */
export function setUser(user: User) {
  appStore.setState((state) => {
    if (state.user?.userId === user.userId) return state

    return { ...initialAppState, user }
  })
}

/** Очищает данные пользователя, доступа и меню. */
export function clearAppStore() {
  appStore.setState(() => initialAppState)
}
