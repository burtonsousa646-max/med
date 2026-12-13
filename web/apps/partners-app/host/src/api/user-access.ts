import { unwrap, type Client } from '@platform/api-client'
import type { components, paths } from '@platform/api-client/generated/platform'

export type PartnerAccessResponse = components['schemas']['PartnerAccess']

/** Получает роль и права пользователя с подтверждённой сессией. */
export async function fetchUserAccess(
  api: Client<paths>,
  signal: AbortSignal,
): Promise<PartnerAccessResponse> {
  return unwrap(await api.GET('/v1/partners/access', { signal }))
}
