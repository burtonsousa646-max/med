import { status, type ServiceError } from '@grpc/grpc-js'
import type { Request } from 'express'
import type { Operation } from '../openapi'
import { GatewayError } from '../errors.ts'
import type { RequestScope } from '../grpc'
import { AuthGrpcClient } from './client.ts'
import { cookie } from './cookies.ts'

export type SessionIdentity = { userId: string; verifiedEmail: string }
/** Только подтверждённая Auth идентичность передаётся прикладным обработчикам. */
export class AuthPolicy {
  private readonly identities = new WeakMap<Request, SessionIdentity>()
  constructor(
    private readonly client: AuthGrpcClient,
    private readonly origins: readonly string[],
  ) {}
  async authorize(
    req: Request,
    operation: Operation,
    scope: RequestScope,
    userActivity?: boolean,
  ): Promise<void> {
    if (Array.isArray(operation.security) && operation.security.length === 0) {
      if (operation.operationId === 'getFeatureFlags') {
        const accessToken = cookie(req, 'access_token')
        if (accessToken) {
          try {
            const identity = await this.client.validateSession(
              { accessToken, userActivity: false },
              scope,
            )
            if (!identity.userId || !identity.verifiedEmail) throw new GatewayError(503)
            this.identities.set(req, identity)
          } catch (error) {
            const rpc = error && typeof error === 'object' ? (error as Partial<ServiceError>) : {}
            if (rpc.code !== status.UNAUTHENTICATED) throw new GatewayError(503)
          }
        }
      }
      return
    }
    // Refresh и выход используют отдельную cookie и проверяют её в Auth сами.
    if (operation.operationId === 'refreshSession' || operation.operationId === 'endSession') return
    const scheme: unknown = Array.isArray(operation.security) ? operation.security[0] : undefined
    if (
      !Array.isArray(operation.security) ||
      operation.security.length !== 1 ||
      !scheme ||
      typeof scheme !== 'object' ||
      !Object.hasOwn(scheme, 'Access')
    )
      throw new GatewayError(401)
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      (!req.headers.origin || !this.origins.includes(req.headers.origin))
    )
      throw new GatewayError(403)
    const accessToken = cookie(req, 'access_token')
    if (!accessToken) throw new GatewayError(401)
    // Каждый защищённый маршрут явно определяет, считается ли он пользовательской активностью.
    if (userActivity === undefined) throw new GatewayError(503)
    try {
      const identity = await this.client.validateSession({ accessToken, userActivity }, scope)
      if (!identity.userId || !identity.verifiedEmail) throw new GatewayError(503)
      this.identities.set(req, identity)
    } catch (error) {
      const rpc = error && typeof error === 'object' ? (error as Partial<ServiceError>) : {}
      if (rpc.code === status.UNAUTHENTICATED) {
        if (rpc.details === 'access_expired') throw new AccessExpiredError()
        throw new GatewayError(401)
      }
      throw new GatewayError(503)
    }
  }
  getIdentity(req: Request): SessionIdentity | undefined {
    return this.identities.get(req)
  }
}
export class AccessExpiredError extends GatewayError {
  constructor() {
    super(401)
    this.name = 'AccessExpiredError'
  }
}
/** Ограниченные машинные ошибки Auth никогда не раскрывают details внешних исключений. */
export function authFailure(error: unknown): never {
  const rpc = error && typeof error === 'object' ? (error as Partial<ServiceError>) : {}
  if (rpc.code === status.INVALID_ARGUMENT) throw new GatewayError(400)
  if (rpc.code === status.UNAUTHENTICATED) throw new GatewayError(401)
  if (rpc.code === status.RESOURCE_EXHAUSTED) throw new GatewayError(429)
  throw new GatewayError(503)
}
