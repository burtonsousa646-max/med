import { Controller, Inject } from '@nestjs/common'
import { GrpcMethod } from '@nestjs/microservices'
import type {
  AssignEmployeeBranchRequest,
  EnsureUserProfileRequest,
  GetUserAccessRequest,
  GetUserProfileRequest,
  ResolveCampaignOrganizationRequest,
  GetRepresentativeRequest,
  PartnersServiceController,
} from '@platform/contracts/partners/v1/partners'
import {
  AssignEmployeeBranch,
  EnsureUserProfile,
  GetUserAccess,
  GetUserProfile,
  ResolveCampaignOrganization,
} from '../application'
import { rpcFailure } from './rpc-failure.ts'

/** Внутренние операции регистрации для Auth и чтения для Gateway. */
@Controller()
export class ProfileController implements Pick<
  PartnersServiceController,
  | 'assignEmployeeBranch'
  | 'ensureUserProfile'
  | 'getUserProfile'
  | 'getUserAccess'
  | 'resolveCampaignOrganization'
  | 'getRepresentative'
> {
  constructor(
    @Inject(AssignEmployeeBranch) private readonly assign: AssignEmployeeBranch,
    @Inject(EnsureUserProfile) private readonly ensure: EnsureUserProfile,
    @Inject(GetUserProfile) private readonly get: GetUserProfile,
    @Inject(GetUserAccess) private readonly access: GetUserAccess,
    @Inject(ResolveCampaignOrganization) private readonly resolve: ResolveCampaignOrganization,
  ) {}

  /** Получает ID менеджера из подтверждённой Gateway сессии. */
  @GrpcMethod('PartnersService', 'AssignEmployeeBranch')
  assignEmployeeBranch(request: AssignEmployeeBranchRequest) {
    return this.assign.execute(request).catch(rpcFailure)
  }

  /** Обрабатывает команду регистрации от Auth. */
  @GrpcMethod('PartnersService', 'EnsureUserProfile')
  async ensureUserProfile(request: EnsureUserProfileRequest) {
    const userId = await this.ensure
      .execute(request.registrationId, request.verifiedEmail)
      .catch(rpcFailure)
    return { userId }
  }

  /** Возвращает контакты пользователя и его актуальную организацию. */
  @GrpcMethod('PartnersService', 'GetUserProfile')
  async getUserProfile(request: GetUserProfileRequest) {
    const profile = await this.get.execute(request.userId).catch(rpcFailure)
    return { profile }
  }

  @GrpcMethod('PartnersService', 'GetUserAccess')
  getUserAccess(request: GetUserAccessRequest) {
    return this.access.execute(request.userId, request.organizationId).catch(rpcFailure)
  }

  @GrpcMethod('PartnersService', 'ResolveCampaignOrganization')
  async resolveCampaignOrganization(request: ResolveCampaignOrganizationRequest) {
    const organization = await this.resolve
      .execute(request.userId, request.inn, request.customerName)
      .catch(rpcFailure)
    return { organization }
  }

  @GrpcMethod('PartnersService', 'GetRepresentative')
  async getRepresentative(request: GetRepresentativeRequest) {
    const profile = await this.get
      .representative(request.userId, request.organizationId)
      .catch(rpcFailure)
    return { profile }
  }
}
