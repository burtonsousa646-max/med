import { Store } from '@tanstack/react-store'
import type { SessionState } from '@platform/web-session-context'
import { api } from '../../api'

export const sessionStore = new Store<SessionState>({ api, status: 'checking' })
