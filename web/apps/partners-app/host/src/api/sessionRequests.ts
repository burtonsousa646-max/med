import { unwrap, type Client } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'

export function profileQuery(api: Client<paths>) {
  return {
    queryKey: ['session', 'profile'],
    staleTime: 0,
    retry: false,
    queryFn: async ({ signal }: { signal: AbortSignal }) =>
      unwrap(await api.GET('/v1/partners/profile', { signal })),
  }
}

export async function refreshSession(api: Client<paths>, signal: AbortSignal) {
  unwrap(await api.POST('/v1/auth/sessions/refresh', { signal }))
}
