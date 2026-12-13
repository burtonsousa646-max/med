import { unwrap, type Client } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'

/** Получает профиль текущего пользователя от Gateway. */
async function fetchProfile(api: Client<paths>, signal: AbortSignal) {
  return unwrap(await api.GET('/v1/partners/profile', { signal }))
}

/** Настраивает запрос профиля для проверки текущей сессии. */
export function profileQuery(api: Client<paths>) {
  return {
    queryKey: ['session', 'profile'],
    staleTime: 0,
    retry: false,
    queryFn: ({ signal }: { signal: AbortSignal }) => fetchProfile(api, signal),
  }
}
