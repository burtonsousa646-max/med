import type { FeatureFlagsClient } from '@platform/feature-flags'
import { GatewayError, OperationAccessDeniedError, SectionAccessDeniedError } from '../errors.ts'
import type { RequestScope } from '../grpc'
import type { SectionOperationAccess } from '../openapi'
import type { PartnersGrpcClient } from '../partners/client.ts'
import type { SessionIdentity } from './policy.ts'

/** Проверяет допуск к операции по свежему набору прав подтверждённого пользователя. */
export class SectionAccessPolicy {
  constructor(
    private readonly partners: Pick<PartnersGrpcClient, 'getUserAccess'>,
    private readonly flags: Pick<FeatureFlagsClient, 'isEnabled'>,
  ) {}

  async authorize(
    access: SectionOperationAccess,
    identity: SessionIdentity,
    scope: RequestScope,
  ): Promise<void> {
    const { roleCode, permissions } = await this.partners
      .getUserAccess({ userId: identity.userId }, scope)
      .catch(() => {
        throw new GatewayError(503)
      })
    if (!roleCode || !Array.isArray(permissions)) throw new GatewayError(503)

    const effective = new Set(permissions)
    if (
      !effective.has(access.sectionPermission) ||
      (access.flag !== undefined && !this.flags.isEnabled(access.flag, { userId: identity.userId }))
    ) {
      throw new SectionAccessDeniedError(access.section)
    }

    if (access.actionPermissions?.some((permission) => !effective.has(permission))) {
      throw new OperationAccessDeniedError()
    }
  }
}
