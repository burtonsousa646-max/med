import {
  credentials,
  makeGenericClientConstructor,
  type CallOptions,
  type Client,
  type ClientUnaryCall,
  type Metadata,
  type ServiceDefinition,
  type ServiceError,
} from '@grpc/grpc-js'
import { loadSync } from '@grpc/proto-loader'
import { PROTO_LOADER_OPTIONS, protoPath } from '@platform/contracts'
import type {
  UpdateSalesPointRequest,
  UpdateSalesPointResponse,
  CreateSalesPointRequest,
  CreateSalesPointResponse,
  ListCampaignSalesPointsRequest,
  ListCampaignSalesPointsResponse,
  ListOrganizationSalesPointsRequest,
  ListOrganizationSalesPointsResponse,
  ResolveCampaignOrganizationRequest,
  ResolveCampaignOrganizationResponse,
  AssignEmployeeBranchRequest,
  AssignEmployeeBranchResponse,
  GetUserAccessRequest,
  GetUserAccessResponse,
  GetUserProfileRequest,
  GetUserProfileResponse,
  CreateInvitationRequest,
  CreateInvitationResponse,
  CreateRoleInvitationRequest,
  CreateRoleInvitationResponse,
  CheckInvitationRequest,
  CheckInvitationResponse,
  AcceptInvitationRequest,
  AcceptInvitationResponse,
  RevokeInvitationRequest,
  RevokeInvitationResponse,
} from '@platform/contracts/partners/v1/partners'
import { GrpcCallExecutor, type RequestScope } from '../grpc'

type Unary<I, O> = (
  request: I,
  metadata: Metadata,
  options: CallOptions,
  callback: (error: ServiceError | null, result?: O) => void,
) => ClientUnaryCall
interface NativePartners extends Client {
  listOrganizationSalesPoints: Unary<
    ListOrganizationSalesPointsRequest,
    ListOrganizationSalesPointsResponse
  >
  listCampaignSalesPoints: Unary<ListCampaignSalesPointsRequest, ListCampaignSalesPointsResponse>
  createSalesPoint: Unary<CreateSalesPointRequest, CreateSalesPointResponse>
  updateSalesPoint: Unary<UpdateSalesPointRequest, UpdateSalesPointResponse>
  resolveCampaignOrganization: Unary<
    ResolveCampaignOrganizationRequest,
    ResolveCampaignOrganizationResponse
  >
  assignEmployeeBranch: Unary<AssignEmployeeBranchRequest, AssignEmployeeBranchResponse>
  getUserAccess: Unary<GetUserAccessRequest, GetUserAccessResponse>
  getUserProfile: Unary<GetUserProfileRequest, GetUserProfileResponse>
  createInvitation: Unary<CreateInvitationRequest, CreateInvitationResponse>
  createRoleInvitation: Unary<CreateRoleInvitationRequest, CreateRoleInvitationResponse>
  checkInvitation: Unary<CheckInvitationRequest, CheckInvitationResponse>
  acceptInvitation: Unary<AcceptInvitationRequest, AcceptInvitationResponse>
  revokeInvitation: Unary<RevokeInvitationRequest, RevokeInvitationResponse>
}
/** Клиент Partners разделяет бюджет HTTP-запроса и не повторяет команды. */
export class PartnersGrpcClient {
  private readonly client: NativePartners
  private readonly executor: GrpcCallExecutor
  constructor(target: string, timeoutMs: number) {
    const definition = loadSync(protoPath('partners/v1/partners.proto'), {
      ...PROTO_LOADER_OPTIONS,
      includeDirs: [...PROTO_LOADER_OPTIONS.includeDirs],
    })
    const service = definition['platform.partners.v1.PartnersService'] as ServiceDefinition
    const Constructor = makeGenericClientConstructor(service, 'PartnersService') as unknown as new (
      address: string,
      creds: ReturnType<typeof credentials.createInsecure>,
      options: object,
    ) => NativePartners
    this.client = new Constructor(target, credentials.createInsecure(), {
      'grpc.enable_retries': 0,
    })
    this.executor = new GrpcCallExecutor(timeoutMs)
  }
  /** Передаёт версию и явный признак активности точки. */
  updateSalesPoint(request: UpdateSalesPointRequest, scope: RequestScope) {
    return this.executor.execute<UpdateSalesPointResponse>(
      (metadata, deadline, callback) =>
        this.client.updateSalesPoint(request, metadata, { deadline }, callback),
      scope,
    )
  }

  /** Сохраняет исходный ключ создания точки. */
  createSalesPoint(request: CreateSalesPointRequest, scope: RequestScope) {
    return this.executor.execute<CreateSalesPointResponse>(
      (metadata, deadline, callback) =>
        this.client.createSalesPoint(request, metadata, { deadline }, callback),
      scope,
    )
  }

  /** Запрашивает только активные точки для кампании. */
  listCampaignSalesPoints(request: ListCampaignSalesPointsRequest, scope: RequestScope) {
    return this.executor.execute<ListCampaignSalesPointsResponse>(
      (metadata, deadline, callback) =>
        this.client.listCampaignSalesPoints(request, metadata, { deadline }, callback),
      scope,
    )
  }

  /** Читает страницу общего справочника. */
  listOrganizationSalesPoints(request: ListOrganizationSalesPointsRequest, scope: RequestScope) {
    return this.executor.execute<ListOrganizationSalesPointsResponse>(
      (metadata, deadline, callback) =>
        this.client.listOrganizationSalesPoints(request, metadata, { deadline }, callback),
      scope,
    )
  }

  /** Добавляет организацию по ИНН без обращения к Launcher. */
  resolveCampaignOrganization(request: ResolveCampaignOrganizationRequest, scope: RequestScope) {
    return this.executor.execute<ResolveCampaignOrganizationResponse>(
      (metadata, deadline, callback) =>
        this.client.resolveCampaignOrganization(request, metadata, { deadline }, callback),
      scope,
    )
  }
  /** Назначает филиал с исходным ключом повтора и ожидаемой версией. */
  assignEmployeeBranch(request: AssignEmployeeBranchRequest, scope: RequestScope) {
    return this.executor.execute<AssignEmployeeBranchResponse>(
      (metadata, deadline, callback) =>
        this.client.assignEmployeeBranch(request, metadata, { deadline }, callback),
      scope,
    )
  }
  getUserAccess(request: GetUserAccessRequest, scope: RequestScope) {
    return this.executor.execute<GetUserAccessResponse>(
      (metadata, deadline, callback) =>
        this.client.getUserAccess(request, metadata, { deadline }, callback),
      scope,
    )
  }
  getUserProfile(request: GetUserProfileRequest, scope: RequestScope) {
    return this.executor.execute<GetUserProfileResponse>(
      (metadata, deadline, callback) =>
        this.client.getUserProfile(request, metadata, { deadline }, callback),
      scope,
    )
  }
  createInvitation(request: CreateInvitationRequest, scope: RequestScope) {
    return this.executor.execute<CreateInvitationResponse>(
      (metadata, deadline, callback) =>
        this.client.createInvitation(request, metadata, { deadline }, callback),
      scope,
    )
  }
  /** Передаёт выбор представителя с исходным ключом и общим дедлайном запроса. */
  createRoleInvitation(request: CreateRoleInvitationRequest, scope: RequestScope) {
    return this.executor.execute<CreateRoleInvitationResponse>(
      (metadata, deadline, callback) =>
        this.client.createRoleInvitation(request, metadata, { deadline }, callback),
      scope,
    )
  }

  /** Проверяет адресата по сессии, не отправляя команду принятия. */
  checkInvitation(request: CheckInvitationRequest, scope: RequestScope) {
    return this.executor.execute<CheckInvitationResponse>(
      (metadata, deadline, callback) =>
        this.client.checkInvitation(request, metadata, { deadline }, callback),
      scope,
    )
  }

  acceptInvitation(request: AcceptInvitationRequest, scope: RequestScope) {
    return this.executor.execute<AcceptInvitationResponse>(
      (metadata, deadline, callback) =>
        this.client.acceptInvitation(request, metadata, { deadline }, callback),
      scope,
    )
  }
  revokeInvitation(request: RevokeInvitationRequest, scope: RequestScope) {
    return this.executor.execute<RevokeInvitationResponse>(
      (metadata, deadline, callback) =>
        this.client.revokeInvitation(request, metadata, { deadline }, callback),
      scope,
    )
  }
  close(): void {
    this.client.close()
  }
}
