/** Пользователь, данные которого доступны всему host. */
export interface User {
  userId: string
}

export interface UsersState {
  user: User | null
}
