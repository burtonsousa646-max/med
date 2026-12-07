import { unwrap, type Client } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'

// Без кода запрашиваем письмо; с кодом подтверждаем вход.
export interface EmailAuthRequest {
  email: string
  code?: string
}

export async function authenticateByEmail(api: Client<paths>, body: EmailAuthRequest) {
  let response
  try {
    response = await api.POST('/v1/auth/email', { body })
  } catch (error) {
    throw new Error('Сервис временно недоступен. Попробуйте ещё раз.', { cause: error })
  }
  unwrap(response)

  // Для запроса письма контракт предусматривает 202, для подтверждения входа — 204.
  const expectedStatus = body.code ? 204 : 202
  if (response.response.status !== expectedStatus) {
    throw new Error('Сервис временно недоступен. Попробуйте ещё раз.')
  }
}
