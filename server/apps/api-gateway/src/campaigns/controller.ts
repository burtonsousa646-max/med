import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Optional,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common'
import { CampaignDecision } from '@platform/contracts/campaign-launcher/v1/campaign_launcher'
import { decisionFailure } from './decision-failure.ts'
import { status } from '@grpc/grpc-js'
import type { Request } from 'express'
import type { components } from '../generated/platform.ts'
import { AuthPolicy } from '../auth/policy.ts'
import { RequestContexts } from '../context.ts'
import { GatewayError, InvitationRequiredError } from '../errors.ts'
import { LauncherGrpcClient } from './client.ts'
import { business, proposal, snapshot } from './mapping.ts'

/** Адаптирует только авторизованные операции кабинета. Членство проверяет Launcher. */
@Controller('/api/v1/campaign/drafts')
export class CampaignController {
  /** Использует проверенную сессию и общий бюджет запроса. */
  constructor(
    @Inject(LauncherGrpcClient) private readonly client: LauncherGrpcClient,
    @Optional() @Inject(AuthPolicy) private readonly auth: AuthPolicy | undefined,
    @Inject(RequestContexts) private readonly contexts: RequestContexts,
  ) {}

  /** Сессия подтверждает пользователя. Идентификатор компании от браузера не принимается. */
  private actor(req: Request) {
    const identity = this.auth?.getIdentity(req)
    if (!identity) throw new GatewayError(401)
    return { userId: identity.userId, companyId: '' }
  }

  /** Собирает цель из проверенной сессии и UUID пути. */
  private target(req: Request, draftId: string) {
    return { owner: { authenticated: this.actor(req) }, draftId }
  }

  /** Сохраняет первый неполный шаг под ключом клиента. */
  @Post()
  async createCampaignDraft(
    @Req() req: Request,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() body: components['schemas']['CampaignCreate'],
  ) {
    const result = await this.client.createDraft(
      {
        owner: { authenticated: this.actor(req) },
        idempotencyKey,
        profile: undefined,
        business: business('business' in body ? body.business : undefined),
        proposal: proposal('proposal' in body ? body.proposal : undefined),
      },
      this.contexts.get(req),
    )
    return snapshot(result.draft)
  }

  /** Передаёт непрозрачный курсор и размер страницы. */
  @Get()
  async listCampaigns(
    @Req() req: Request,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    const result = await this.client.listCampaigns(
      { actor: this.actor(req), limit: Number(limit ?? 20), cursor },
      this.contexts.get(req),
    )
    return { items: result.items.map(snapshot), nextCursor: result.nextCursor }
  }

  /** Читает доступную карточку. */
  @Get(':draftId')
  async getCampaignDraft(@Req() req: Request, @Param('draftId') id: string) {
    const result = await this.client.getDraft(
      { target: this.target(req, id) },
      this.contexts.get(req),
    )
    return snapshot(result.draft)
  }

  /** Заменяет редактируемые поля с проверкой версии в Launcher. */
  @Put(':draftId')
  async saveCampaignDraft(
    @Req() req: Request,
    @Param('draftId') id: string,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() body: components['schemas']['CampaignSave'],
  ) {
    const result = await this.client.saveDraft(
      {
        target: this.target(req, id),
        idempotencyKey,
        revision: body.revision,
        business: business(body.business),
        proposal: proposal(body.proposal),
      },
      this.contexts.get(req),
    )
    return snapshot(result.draft)
  }

  /** Привязывает личный черновик от имени автора, подтверждённого сессией. */
  @Post(':draftId/bind-organization')
  @HttpCode(200)
  async bindCampaignOrganization(
    @Req() req: Request,
    @Param('draftId') id: string,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() { inn, revision }: components['schemas']['CampaignBind'],
  ) {
    const target = this.target(req, id)
    const { draft } = await this.client
      .bindOrganization({ target, idempotencyKey, inn, revision }, this.contexts.get(req))
      .catch((error: unknown) => {
        if (
          error &&
          typeof error === 'object' &&
          'code' in error &&
          error.code === status.ALREADY_EXISTS
        )
          throw new InvitationRequiredError()
        throw error
      })
    if (
      !draft?.organizationId ||
      draft.id !== id.toLowerCase() ||
      draft.authorId !== target.owner.authenticated.userId.toLowerCase() ||
      draft.business?.inn !== inn
    )
      throw new GatewayError(503)
    return snapshot(draft)
  }

  /** Выбор действия определяется маршрутом, а полномочия — подтверждённой сессией. */
  private async decide(
    req: Request,
    id: string,
    idempotencyKey: string,
    revision: number,
    decision: CampaignDecision,
    reason?: string,
  ) {
    const result = await this.client
      .decideCampaign(
        {
          target: this.target(req, id),
          idempotencyKey,
          revision,
          decision,
          ...(reason !== undefined && { reason }),
        },
        this.contexts.get(req),
      )
      .catch(decisionFailure)
    if (result.draft?.id !== id.toLowerCase()) throw new GatewayError(503)
    return snapshot(result.draft)
  }

  @Post(':draftId/submit')
  @HttpCode(200)
  submitCampaign(
    @Req() req: Request,
    @Param('draftId') id: string,
    @Headers('idempotency-key') key: string,
    @Body() body: components['schemas']['CampaignDecision'],
  ) {
    return this.decide(req, id, key, body.revision, CampaignDecision.CAMPAIGN_DECISION_SUBMIT)
  }

  @Post(':draftId/approve')
  @HttpCode(200)
  approveCampaign(
    @Req() req: Request,
    @Param('draftId') id: string,
    @Headers('idempotency-key') key: string,
    @Body() body: components['schemas']['CampaignDecision'],
  ) {
    return this.decide(req, id, key, body.revision, CampaignDecision.CAMPAIGN_DECISION_APPROVE)
  }

  @Post(':draftId/reject')
  @HttpCode(200)
  rejectCampaign(
    @Req() req: Request,
    @Param('draftId') id: string,
    @Headers('idempotency-key') key: string,
    @Body() body: components['schemas']['CampaignRejection'],
  ) {
    return this.decide(
      req,
      id,
      key,
      body.revision,
      CampaignDecision.CAMPAIGN_DECISION_REJECT,
      body.reason,
    )
  }

  /** Удаляет только указанную версию. */
  @Delete(':draftId')
  @HttpCode(204)
  async deleteCampaignDraft(
    @Req() req: Request,
    @Param('draftId') id: string,
    @Headers('idempotency-key') idempotencyKey: string,
    @Query('revision') revision: string,
  ) {
    await this.client.deleteDraft(
      { target: this.target(req, id), idempotencyKey, revision: Number(revision) },
      this.contexts.get(req),
    )
  }
}
