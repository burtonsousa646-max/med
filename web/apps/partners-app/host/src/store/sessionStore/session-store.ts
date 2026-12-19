import { Store } from '@tanstack/react-store'
import type { SessionState } from '@platform/web-session-context'

export const sessionStore = new Store<SessionState>({ status: 'checking' })
