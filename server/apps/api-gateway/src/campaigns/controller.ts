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
import type { Request } from 'express'
import type { components } from '../generated/platform.ts'
import { AuthPolicy } from '../auth/policy.ts'
import { RequestContexts } from '../context.ts'
import { GatewayError } from '../errors.ts'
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
