import { queryClient, responseError } from '../api'
import { sessionKey } from './MvpSession'
import { partnerDemo, mockStaffRequest } from './mvp-demo'

const endpoint: unknown = import.meta.env.VITE_API_URL
export const base = (typeof endpoint === 'string' ? endpoint : '/api').replace(/\/$/, '') + '/v4/staff'

export class StaffError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function staffRequest<T>(path: string, options: { body?: object; signal?: AbortSignal } = {}): Promise<T> {
  const { body, signal } = options
  if (partnerDemo) return await mockStaffRequest(path,body) as T
  const response = await fetch(base + path, {
    credentials: 'include', cache: 'no-store', signal,
    ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  if (!response.ok) {
    if (response.status === 401) queryClient.setQueryData(sessionKey, null)
    const message = await responseError(response, 'Не удалось выполнить запрос. Попробуйте ещё раз')
    throw new StaffError(response.status, message)
  }
  const payload: unknown = await response.json()
  return payload as T
}
