import { credentials, makeGenericClientConstructor, type ServiceDefinition } from '@grpc/grpc-js'
import { loadSync } from '@grpc/proto-loader'
import { PROTO_LOADER_OPTIONS, protoPath } from '@platform/contracts'
import type {
  DecideCampaignRequest,
  DecideCampaignResponse,
  BindOrganizationRequest,
  BindOrganizationResponse,
  CreateDraftRequest,
  CreateDraftResponse,
  GetDraftRequest,
  GetDraftResponse,
  ListCampaignsRequest,
  ListCampaignsResponse,
  SaveDraftRequest,
  SaveDraftResponse,
  DeleteDraftRequest,
  DeleteDraftResponse,
} from '@platform/contracts/campaign-launcher/v1/campaign_launcher'
import { GrpcCallExecutor, type RequestScope } from '../grpc'
import type { NativeLauncher } from './client.types.ts'

/** Клиент Launcher разделяет бюджет HTTP-запроса и не повторяет команды. */
export class LauncherGrpcClient {
  private readonly client: NativeLauncher
  private readonly executor: GrpcCallExecutor

  /** Использует единый дедлайн Gateway и отключает транспортные повторы. */
  constructor(target: string, timeoutMs: number) {
    const definition = loadSync(protoPath('campaign-launcher/v1/campaign_launcher.proto'), {
      ...PROTO_LOADER_OPTIONS,
      includeDirs: [...PROTO_LOADER_OPTIONS.includeDirs],
    })
    const service = definition[
      'platform.campaign_launcher.v1.CampaignLauncherService'
    ] as ServiceDefinition
    const Constructor = makeGenericClientConstructor(
      service,
      'CampaignLauncherService',
    ) as unknown as new (
      address: string,
      creds: ReturnType<typeof credentials.createInsecure>,
      options: object,
    ) => NativeLauncher
    this.client = new Constructor(target, credentials.createInsecure(), {
      'grpc.enable_retries': 0,
    })
    this.executor = new GrpcCallExecutor(timeoutMs)
  }

  /** Передаёт первое изменение без подстановки профиля. */
  createDraft(request: CreateDraftRequest, scope: RequestScope) {
    return this.executor.execute<CreateDraftResponse>(
      (metadata, deadline, callback) =>
        this.client.createDraft(request, metadata, { deadline }, callback),
      scope,
    )
  }

  /** Читает доступную версию. */
  getDraft(request: GetDraftRequest, scope: RequestScope) {
    return this.executor.execute<GetDraftResponse>(
      (metadata, deadline, callback) =>
        this.client.getDraft(request, metadata, { deadline }, callback),
      scope,
    )
  }

  /** Запрашивает страницу с исходным курсором. */
  listCampaigns(request: ListCampaignsRequest, scope: RequestScope) {
    return this.executor.execute<ListCampaignsResponse>(
      (metadata, deadline, callback) =>
        this.client.listCampaigns(request, metadata, { deadline }, callback),
      scope,
    )
  }

  /** Передаёт замену снимка с ревизией. */
  saveDraft(request: SaveDraftRequest, scope: RequestScope) {
    return this.executor.execute<SaveDraftResponse>(
      (metadata, deadline, callback) =>
        this.client.saveDraft(request, metadata, { deadline }, callback),
      scope,
    )
  }

  /** Выполняет привязку с исходными ключом, версией и бюджетом запроса. */
  bindOrganization(request: BindOrganizationRequest, scope: RequestScope) {
    return this.executor.execute<BindOrganizationResponse>(
      (metadata, deadline, callback) =>
        this.client.bindOrganization(request, metadata, { deadline }, callback),
      scope,
    )
  }

  /** Передаёт решение без автоматического повтора команды. */
  decideCampaign(request: DecideCampaignRequest, scope: RequestScope) {
    return this.executor.execute<DecideCampaignResponse>(
      (metadata, deadline, callback) =>
        this.client.decideCampaign(request, metadata, { deadline }, callback),
      scope,
    )
  }

  /** Передаёт удаление с исходным ключом. */
  deleteDraft(request: DeleteDraftRequest, scope: RequestScope) {
    return this.executor.execute<DeleteDraftResponse>(
      (metadata, deadline, callback) =>
        this.client.deleteDraft(request, metadata, { deadline }, callback),
      scope,
    )
  }

  /** Освобождает канал при остановке Gateway. */
  onModuleDestroy() {
    this.client.close()
  }
}
