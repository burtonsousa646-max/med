import { Store } from '@tanstack/react-store'
import type { User } from './user'

export interface AppState {
  user: User | null
}

export const appStore = new Store<AppState>({ user: null })
