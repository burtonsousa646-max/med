import { Controller, Inject } from '@nestjs/common'
import { GrpcMethod, RpcException } from '@nestjs/microservices'
import { Metadata, status } from '@grpc/grpc-js'
import {
  DraftStatus,
  CampaignDecision,
  type DecideCampaignRequest,
  ProfileField,
  type CampaignLauncherServiceController,
  type BindOrganizationRequest,
  type CreateDraftRequest,
  type GetDraftRequest,
  type DeleteDraftRequest,
  type ListCampaignsRequest,
  type SaveDraftRequest,
  type DraftOwner,
  type Draft,
} from '@platform/contracts/campaign-launcher/v1/campaign_launcher'
import { DraftOperations } from '../application'
import { FieldErrors, DraftError, type DraftView } from '../domain'

/** Преобразует причины отказа без раскрытия содержимого черновика. */
function failure(error: unknown): never {
  if (error instanceof FieldErrors) {
    const metadata = new Metadata()
    metadata.set('campaign-fields-bin', Buffer.from(JSON.stringify(error.fields)))
    throw new RpcException({
      code: status.FAILED_PRECONDITION,
      message: 'Проверьте заполнение кампании',
      metadata,
    })
  }
  const errors = {
    invalid: [status.INVALID_ARGUMENT, 'Некорректные параметры черновика'],
    forbidden: [status.PERMISSION_DENIED, 'Недостаточно полномочий'],
    unauthenticated: [status.UNAUTHENTICATED, 'Требуется вход в кабинет'],
    missing: [status.NOT_FOUND, 'Кампания не найдена'],
    locked: [status.FAILED_PRECONDITION, 'Нельзя изменить данные из профиля'],
    empty: [status.FAILED_PRECONDITION, 'Сначала измените данные кампании'],
    state: [status.FAILED_PRECONDITION, 'Кампания недоступна для изменения'],
    invitation_required: [status.ALREADY_EXISTS, 'invitation_required'],
    conflict: [status.ABORTED, 'Конфликт версии или ключа команды'],
  } as const
  const [code, message] =
    error instanceof DraftError
      ? errors[error.reason]
      : [status.UNAVAILABLE, 'Сервис кампаний временно недоступен']
  throw new RpcException({ code, message })
}

/** Игнорирует устаревший идентификатор посетителя как источник доступа. */
function principal(owner?: DraftOwner) {
  return owner?.visitorId === undefined ? owner?.authenticated : undefined
}

/** Отсутствующий шаг означает пустой снимок редактируемых полей. */
function content(request: CreateDraftRequest | SaveDraftRequest) {
  return {
    business: request.business ?? { inn: '', phone: '', locations: [] },
    proposal: request.proposal ?? { regionIds: [] },
  }
}

/** Переводит прикладные имена полей и статусов в строковые перечисления proto. */
function response(row: DraftView): Draft {
  const fields = {
    inn: ProfileField.PROFILE_FIELD_INN,
    email: ProfileField.PROFILE_FIELD_EMAIL,
    customerName: ProfileField.PROFILE_FIELD_CUSTOMER_NAME,
    phone: ProfileField.PROFILE_FIELD_PHONE,
  }
  return {
    id: row.id,
    authorId: row.authorId,
    revision: row.revision,
    business: row.business,
    proposal: row.proposal,
    organizationId: row.organizationId,
    rejectionReason: row.rejectionReason,
    offerId: row.offerId,
    status: DraftStatus[('DRAFT_STATUS_' + row.status.toUpperCase()) as keyof typeof DraftStatus],
    lockedFields: row.lockedFields.map((field) => fields[field]),
  }
}

/** Внутренний API авторизованного редактора и списка кабинета. */
@Controller()
export class DraftController implements Pick<
  CampaignLauncherServiceController,
  | 'decideCampaign'
  | 'bindOrganization'
  | 'createDraft'
  | 'saveDraft'
  | 'getDraft'
  | 'listCampaigns'
  | 'deleteDraft'
> {
  /** Принимает сценарии Launcher. */
  constructor(@Inject(DraftOperations) private readonly operations: DraftOperations) {}

  /** Профиль из RPC не используется для предзаполнения и допуска. */
  @GrpcMethod('CampaignLauncherService', 'CreateDraft')
  async createDraft(request: CreateDraftRequest) {
    const row = await this.operations
      .create(principal(request.owner), request.idempotencyKey, content(request))
      .catch(failure)
    return { draft: response(row) }
  }

  /** Привязывает личный черновик к организации подтверждённого автора. */
  @GrpcMethod('CampaignLauncherService', 'BindOrganization')
  async bindOrganization({ target, revision, idempotencyKey, inn }: BindOrganizationRequest) {
    const row = await this.operations
      .bind(
        {
          actor: principal(target?.owner),
          id: target?.draftId,
          revision,
          key: idempotencyKey,
        },
        inn,
      )
      .catch(failure)
    return { draft: response(row) }
  }

  /** Запуск не входит в операции внутреннего согласования. */
  @GrpcMethod('CampaignLauncherService', 'DecideCampaign')
  async decideCampaign({
    target,
    revision,
    idempotencyKey,
    decision,
    reason,
  }: DecideCampaignRequest) {
    const actions: Partial<Record<CampaignDecision, 'submit' | 'approve' | 'reject'>> = {
      [CampaignDecision.CAMPAIGN_DECISION_SUBMIT]: 'submit',
      [CampaignDecision.CAMPAIGN_DECISION_APPROVE]: 'approve',
      [CampaignDecision.CAMPAIGN_DECISION_REJECT]: 'reject',
    }
    const action = actions[decision]
    if (!action || (action !== 'reject' && reason !== undefined))
      return failure(new DraftError('invalid'))
    const row = await this.operations
      .decide(
        { actor: principal(target?.owner), id: target?.draftId, revision, key: idempotencyKey },
        action,
        reason,
      )
      .catch(failure)
    return { draft: response(row) }
  }

  /** Читает карточку по обязательному UUID. */
  @GrpcMethod('CampaignLauncherService', 'GetDraft')
  async getDraft({ target }: GetDraftRequest) {
    const row = await this.operations
      .get({ actor: principal(target?.owner), id: target?.draftId })
      .catch(failure)
    return { draft: response(row) }
  }

  /** Возвращает одну страницу доступных кампаний. */
  @GrpcMethod('CampaignLauncherService', 'ListCampaigns')
  async listCampaigns({ actor, limit, cursor }: ListCampaignsRequest) {
    const page = await this.operations.list(actor, limit, cursor).catch(failure)
    return { ...page, items: page.items.map(response) }
  }

  /** Сохраняет полный снимок с проверкой ревизии. */
  @GrpcMethod('CampaignLauncherService', 'SaveDraft')
  async saveDraft(request: SaveDraftRequest) {
    const { target, revision, idempotencyKey } = request
    const row = await this.operations
      .save(
        { actor: principal(target?.owner), id: target?.draftId, revision, key: idempotencyKey },
        content(request),
      )
      .catch(failure)
    return { draft: response(row) }
  }

  /** Принимает удаление с ключом команды. */
  @GrpcMethod('CampaignLauncherService', 'DeleteDraft')
  async deleteDraft({ target, revision, idempotencyKey }: DeleteDraftRequest) {
    await this.operations
      .remove({
        actor: principal(target?.owner),
        id: target?.draftId,
        revision,
        key: idempotencyKey,
      })
      .catch(failure)
    return {}
  }
}
