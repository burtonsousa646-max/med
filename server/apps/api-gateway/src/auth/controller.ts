import { Body, Controller, Delete, Inject, Post, Req, Res } from '@nestjs/common'
import type { Request, Response } from 'express'
import { RequestContexts } from '../context.ts'
import { ClientIdentityResolver } from '../client-identity'
import { GatewayError } from '../errors.ts'
import { AuthGrpcClient } from './client.ts'
import { clearTokens, cookie, setTokens, VisitorCookies } from './cookies.ts'
import { EmailRateLimiter } from './limiter.ts'
import { authFailure } from './policy.ts'

export const AUTH_ORIGINS = Symbol('AUTH_ORIGINS')
/** Операции входа проверяют Origin и не возвращают токены в теле ответа. */
@Controller('/api')
export class AuthController {
  constructor(
    @Inject(AuthGrpcClient) private readonly auth: AuthGrpcClient,
    @Inject(EmailRateLimiter) private readonly limiter: EmailRateLimiter,
    @Inject(VisitorCookies) private readonly visitors: VisitorCookies,
    @Inject(ClientIdentityResolver) private readonly identities: ClientIdentityResolver,
    @Inject(RequestContexts) private readonly contexts: RequestContexts,
    @Inject(AUTH_ORIGINS) private readonly origins: readonly string[],
  ) {}
  private checkOrigin(req: Request): void {
    if (!req.headers.origin || !this.origins.includes(req.headers.origin))
      throw new GatewayError(403)
  }
  @Post('/v1/auth/email')
  async authenticateByEmail(
    @Body() body: { email: string; code?: string },
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    this.checkOrigin(req)
    const scope = this.contexts.get(req)
    if (body.code === undefined) {
      const visitor = this.visitors.prepare(req)
      const identity = await this.identities.resolve(req)
      await this.limiter.assertAllowed(visitor.id, identity.canonicalIp, scope)
      this.visitors.commit(res, visitor)
      await this.auth.requestEmailCode({ email: body.email }, scope).catch(authFailure)
      res.status(202).end()
      return
    }
    const result = await this.auth
      .verifyEmailCode({ email: body.email, code: body.code }, scope)
      .catch(authFailure)
    if (!result.tokens?.accessToken || !result.tokens.refreshToken) throw new GatewayError(503)
    setTokens(res, result.tokens.accessToken, result.tokens.refreshToken)
    res.status(204).end()
  }
  @Post('/v1/auth/sessions/refresh')
  async refreshSession(@Req() req: Request, @Res() res: Response): Promise<void> {
    this.checkOrigin(req)
    const refreshToken = cookie(req, 'refresh_token')
    if (!refreshToken) throw new GatewayError(401)
    const result = await this.auth
      .refreshSession({ refreshToken }, this.contexts.get(req))
      .catch(authFailure)
    if (!result.accessToken) throw new GatewayError(503)
    setTokens(res, result.accessToken)
    res.status(204).end()
  }
  @Delete('/v1/auth/sessions')
  async endSession(@Req() req: Request, @Res() res: Response): Promise<void> {
    this.checkOrigin(req)
    const refreshToken = cookie(req, 'refresh_token')
    if (!refreshToken) throw new GatewayError(401)
    await this.auth.revokeSession({ refreshToken }, this.contexts.get(req)).catch(authFailure)
    clearTokens(res)
    res.status(204).end()
  }
}
