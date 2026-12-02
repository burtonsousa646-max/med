import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { Request, Response } from 'express'

const options = { httpOnly: true, secure: true, sameSite: 'lax' as const }
/** Однозначно читает cookie и отклоняет повторённое имя. */
export function cookie(req: Request, name: string): string | undefined {
  const values = (req.headers.cookie ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(name + '='))
  if (values.length !== 1) return undefined
  return values[0]?.slice(name.length + 1)
}
/** Выдаёт и проверяет неподдельный идентификатор посетителя. */
export class VisitorCookies {
  constructor(private readonly secret: string) {}
  private signature(value: string): Buffer {
    return createHmac('sha256', this.secret).update(value).digest()
  }
  prepare(req: Request): { id: string; value?: string } {
    const stored = cookie(req, 'auth_visitor')
    if (stored) {
      const [id, encoded, extra] = stored.split('.')
      if (
        id &&
        /^[A-Za-z0-9_-]{43}$/.test(id) &&
        encoded &&
        /^[A-Za-z0-9_-]{43}$/.test(encoded) &&
        extra === undefined
      ) {
        const actual = Buffer.from(encoded, 'base64url')
        const expected = this.signature(id)
        if (actual.length === expected.length && timingSafeEqual(actual, expected)) return { id }
      }
    }
    const id = randomBytes(32).toString('base64url')
    return { id, value: `${id}.${this.signature(id).toString('base64url')}` }
  }
  commit(res: Response, visitor: { id: string; value?: string }): void {
    if (visitor.value)
      res.cookie('auth_visitor', visitor.value, {
        ...options,
        path: '/api/v1/auth/email',
        maxAge: 2 * 60 * 60 * 1000,
      })
  }
}
export function setTokens(res: Response, access: string, refresh?: string): void {
  res.cookie('access_token', access, { ...options, path: '/api/v1' })
  if (refresh !== undefined)
    res.cookie('refresh_token', refresh, { ...options, path: '/api/v1/auth/sessions' })
}
export function clearTokens(res: Response): void {
  res.clearCookie('access_token', { ...options, path: '/api/v1' })
  res.clearCookie('refresh_token', { ...options, path: '/api/v1/auth/sessions' })
}
