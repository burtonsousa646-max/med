import { unwrap, type Client } from '@platform/api-client'
import type { components, paths } from '@platform/api-client/generated/platform'

export type AppFlags = components['schemas']['AppFeatureFlags']

/** Получает фича-флаги партнёрского приложения от Gateway. */
export async function fetchFeatureFlags(
  api: Client<paths>,
  signal: AbortSignal,
): Promise<AppFlags> {
  return unwrap(
    await api.GET('/v1/feature-flags/{web-app}', {
      params: { path: { 'web-app': 'app' } },
      signal,
    }),
  )
}
