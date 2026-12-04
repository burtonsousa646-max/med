import { unwrap, type Client } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'

export async function loadFlags(api: Client<paths>, signal: AbortSignal) {
  return unwrap(
    await api.GET('/v1/feature-flags/{web-app}', {
      params: { path: { 'web-app': 'app' } },
      signal,
    }),
  )
}
