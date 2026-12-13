import { Store } from '@tanstack/react-store'

import type { AccessState } from './access'
import type { UsersState } from './users'

export type AppState = UsersState & AccessState

export const initialAppState: AppState = {
  user: null,
  access: null,
  sidebarMenu: null,
}

export const appStore = new Store<AppState>(initialAppState)
