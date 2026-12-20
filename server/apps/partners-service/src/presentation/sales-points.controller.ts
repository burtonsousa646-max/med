import { createHash } from 'node:crypto'
import { Controller, Inject } from '@nestjs/common'
import { GrpcMethod, RpcException } from '@nestjs/microservices'
import { status, type Metadata, type ServerUnaryCall } from '@grpc/grpc-js'
import type { PartnersConfig } from '@platform/config'
import type {
  ResolvePlacementBranchRequest,
  ResolvePlacementBranchResponse,
  CheckSalesPointOrganizationRequest,
  CheckSalesPointOrganizationResponse,
  GetOfferOrganizationRequest,
  GetOfferOrganizationResponse,
} from '@platform/contracts/partners/v1/partners'
import { ResolvePlacementBranch, SalesPoints } from '../application'
import { rpcFailure } from './rpc-failure.ts'

export const SALES_POINT_CLIENTS = Symbol('SALES_POINT_CLIENTS')

/** Обслуживает только проверенные вызовы на отдельном порту справочника. */
@Controller()
export class SalesPointsController {
  /** Список отпечатков загружается из проверенных настроек Partners. */
  constructor(
    @Inject(ResolvePlacementBranch) private readonly placement: ResolvePlacementBranch,
    @Inject(SalesPoints) private readonly points: SalesPoints,
    @Inject(SALES_POINT_CLIENTS)
    private readonly clients: NonNullable<PartnersConfig['salesPoints']>['clients'],
  ) {}

  /** Идентичность подтверждает клиентский сертификат соединения. Метаданные клиента не используются. */
  private authorize(
    call: Pick<ServerUnaryCall<unknown, unknown>, 'getAuthContext'>,
    operation: 'read' | 'check' | 'placement',
  ) {
    const auth = call.getAuthContext()
    if (auth.transportSecurityType !== 'ssl' || !auth.sslPeerCertificate?.raw) {
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Требуется сертификат клиента',
      })
    }
    const fingerprint = createHash('sha256').update(auth.sslPeerCertificate.raw).digest('hex')
    const client = this.clients.get(fingerprint)
    if (
      (client === 'offers-service' && operation !== 'placement') ||
      (client === 'campaign-launcher-service' && operation !== 'read')
    )
      return
    throw new RpcException({
      code: status.PERMISSION_DENIED,
      message: 'Нет доступа к операции справочника',
    })
  }

  /** Только Launcher может запрашивать филиал для текущей географии кампании. */
  @GrpcMethod('PartnersService', 'ResolvePlacementBranch')
  async resolvePlacementBranch(
    request: ResolvePlacementBranchRequest,
    _metadata: Metadata,
    call: ServerUnaryCall<ResolvePlacementBranchRequest, ResolvePlacementBranchResponse>,
  ): Promise<ResolvePlacementBranchResponse> {
    this.authorize(call, 'placement')
    return this.placement.execute(request.regionIds).catch(rpcFailure)
  }

  /** Offers получает только выбранные точки и публичные поля организации. */
  @GrpcMethod('PartnersService', 'GetOfferOrganization')
  async getOfferOrganization(
    request: GetOfferOrganizationRequest,
    _metadata: Metadata,
    call: ServerUnaryCall<GetOfferOrganizationRequest, GetOfferOrganizationResponse>,
  ): Promise<GetOfferOrganizationResponse> {
    this.authorize(call, 'read')
    return this.points
      .getOfferOrganization(request.organizationId, request.salesPointIds)
      .catch(rpcFailure)
  }

  /** Offers и Launcher проверяют принадлежность и активность одной точки. */
  @GrpcMethod('PartnersService', 'CheckSalesPointOrganization')
  async checkSalesPointOrganization(
    request: CheckSalesPointOrganizationRequest,
    _metadata: Metadata,
    call: ServerUnaryCall<CheckSalesPointOrganizationRequest, CheckSalesPointOrganizationResponse>,
  ): Promise<CheckSalesPointOrganizationResponse> {
    this.authorize(call, 'check')
    return this.points
      .checkSalesPointOrganization(request.organizationId, request.salesPointId)
      .catch(rpcFailure)
  }
}
