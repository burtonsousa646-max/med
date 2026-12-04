import { useSelector } from '@tanstack/react-store'
import { use } from 'react'
import { SessionContext } from './context'

export function useSession() {
  const context = use(SessionContext)
  if (!context) throw new Error('Host должен подключить SessionProvider')
  const state = useSelector(context.store, (session) => session)
  return { ...state, onAuthenticated: context.actions.onAuthenticated }
}
