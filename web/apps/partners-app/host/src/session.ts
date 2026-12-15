import { api } from './api/client'
import { queryClient } from './api/query-client'
import { createSessionController } from './api/session-controller'
import { denySection } from './store/appStore'

const session = createSessionController({
  api,
  queryClient,
  onSectionDenied: denySection,
})

export const { initialize: initializeSession, checkSession } = session
