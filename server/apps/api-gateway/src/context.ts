import { Injectable } from '@nestjs/common'
import type { Request } from 'express'
import type { StaffScope } from './auth/section-access-policy.types.ts'
import { GatewayError } from './errors.ts'
import { RequestScope } from './grpc'

/** Связывает HTTP-запрос с контекстом его выполнения. */
@Injectable()
export class RequestContexts {
  private readonly staffScopes = new WeakMap<Request, StaffScope>()

  /** Сохраняет только проверенную Partners область доступа. */
  setStaff(request: Request, scope: StaffScope): void {
    this.staffScopes.set(request, scope)
  }

  /** При отсутствии области доступ сотрудника закрыт. */
  staff(request: Request): StaffScope {
    const scope = this.staffScopes.get(request)
    if (!scope) throw new GatewayError(403)
    return scope
  }

  private readonly scopes = new WeakMap<Request, RequestScope>()

  /** Сохраняет контекст для времени жизни запроса. */
  set(request: Request, scope: RequestScope): void {
    this.scopes.set(request, scope)
  }

  /** Возвращает контекст зарегистрированного HTTP-запроса. */
  get(request: Request): RequestScope {
    const scope = this.scopes.get(request)
    if (!scope) throw new GatewayError(503)
    return scope
  }

  /** Удаляет связь после завершения запроса. */
  delete(request: Request): void {
    this.staffScopes.delete(request)
    this.scopes.delete(request)
  }
}
