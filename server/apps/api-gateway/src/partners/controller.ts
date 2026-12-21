import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Put,
  Inject,
  Optional,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common'
import { status, type ServiceError } from '@grpc/grpc-js'
import type {
  Invitation,
  CampaignSalesPoint,
  OrganizationSalesPoint,
} from '@platform/contracts/partners/v1/partners'
import type { components } from '../generated/platform.ts'
import type { Request, Response } from 'express'
import { AuthPolicy } from '../auth/policy.ts'
import { RequestContexts } from '../context.ts'
import { GatewayError, InvitationRequiredError } from '../errors.ts'
import { PartnersGrpcClient } from './client.ts'

/** Не раскрывает внутренние сообщения Partners и данные чужих ресурсов. */
function partnersFailure(error: unknown, missingStatus = 404): never {
  const rpc = error && typeof error === 'object' ? (error as Partial<ServiceError>) : {}
  const codes: Record<number, number> = {
    [status.INVALID_ARGUMENT]: 400,
    [status.PERMISSION_DENIED]: 403,
    [status.NOT_FOUND]: missingStatus,
    [status.ABORTED]: 409,
    [status.ALREADY_EXISTS]: 409,
  }
  throw new GatewayError(typeof rpc.code === 'number' ? (codes[rpc.code] ?? 503) : 503)
}

/** Редактору доступны только поля выбора, даже если Partners вернул расширенную карточку. */
function choice({
  salesPointId: id,
  name,
  address,
}: CampaignSalesPoint): components['schemas']['CampaignSalesPoint'] {
  return { id, name, address }
}

/** Проверяет наличие результата записи и добавляет поля управления справочником. */
function directoryPoint(
  point: OrganizationSalesPoint | undefined,
): components['schemas']['OrganizationSalesPoint'] {
  if (!point) throw new GatewayError(503)
  return { ...choice(point), isActive: point.isActive, revision: point.revision }
}

/** Профиль и приглашения используют только личность, подтверждённую Auth. */
@Controller('/api')
export class PartnersController {
  constructor(
    @Inject(PartnersGrpcClient) private readonly partners: PartnersGrpcClient,
    @Optional() @Inject(AuthPolicy) private readonly auth: AuthPolicy | undefined,
    @Inject(RequestContexts) private readonly contexts: RequestContexts,
  ) {}
  private identity(request: Request) {
    const identity = this.auth?.getIdentity(request)
    if (!identity) throw new GatewayError(503)
    return identity
  }

  /** Показывает обеим ролям также отключённые точки своей организации. */
  @Get('/v1/partners/sales-points')
  async listOrganizationSalesPoints(
    @Req() req: Request,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    const page = await this.partners
      .listOrganizationSalesPoints(
        { actorUserId: this.identity(req).userId, limit: Number(limit ?? 20), cursor },
        this.contexts.get(req),
      )
      .catch(partnersFailure)
    return { items: page.items.map(directoryPoint), nextCursor: page.nextCursor }
  }

  /** Фильтрацию активных точек до пагинации выполняет Partners. */
  @Get('/v1/campaign/sales-points')
  async listCampaignSalesPoints(
    @Req() req: Request,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    const page = await this.partners
      .listCampaignSalesPoints(
        { actorUserId: this.identity(req).userId, limit: Number(limit ?? 20), cursor },
        this.contexts.get(req),
      )
      .catch(partnersFailure)
    return { items: page.items.map(choice), nextCursor: page.nextCursor }
  }

  /** При повторе передаёт тот же ключ без локального создания идентификатора. */
  @Post('/v1/partners/sales-points')
  async createSalesPoint(
    @Req() req: Request,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() { name, address }: components['schemas']['CreateSalesPoint'],
  ) {
    const { point } = await this.partners
      .createSalesPoint(
        { actorUserId: this.identity(req).userId, idempotencyKey, name, address },
        this.contexts.get(req),
      )
      .catch(partnersFailure)
    return directoryPoint(point)
  }

  /** Передаёт исходную ревизию, чтобы параллельная правка не затёрла чужие изменения. */
  @Put('/v1/partners/sales-points/:salesPointId')
  async updateSalesPoint(
    @Req() req: Request,
    @Param('salesPointId') salesPointId: string,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() { name, address, isActive, revision }: components['schemas']['UpdateSalesPoint'],
  ) {
    const { point } = await this.partners
      .updateSalesPoint(
        {
          actorUserId: this.identity(req).userId,
          idempotencyKey,
          salesPointId,
          name,
          address,
          isActive,
          expectedRevision: revision,
        },
        this.contexts.get(req),
      )
      .catch(partnersFailure)
    if (point?.salesPointId !== salesPointId.toLowerCase() || point.revision !== revision + 1)
      throw new GatewayError(503)
    return directoryPoint(point)
  }

  /** Читает права пользователя из сессии, без передачи ответа в HTTP-кеши. */
  @Get('/v1/partners/access')
  async getPartnerAccess(@Req() req: Request, @Res() res: Response): Promise<void> {
    const { userId } = this.identity(req)
    const access = await this.partners
      .getUserAccess({ userId }, this.contexts.get(req))
      .catch(() => {
        throw new GatewayError(503)
      })
    if (!access.roleCode) throw new GatewayError(503)
    res.setHeader('Cache-Control', 'no-store')
    res.status(200).json({
      role: access.roleCode,
      permissions: access.permissions,
    })
  }

  /** Регистрирует организацию без кампании, сохраняя членство при гонке двух запросов. */
  @Post('/v1/partners/organizations')
  async registerPartnerOrganization(
    @Body() { inn }: components['schemas']['RegistrationByInn'],
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const { userId } = this.identity(req)
    const { organization } = await this.partners
      .resolveCampaignOrganization({ userId, inn }, this.contexts.get(req))
      .catch((error: unknown) => {
        if (
          error &&
          typeof error === 'object' &&
          'code' in error &&
          error.code === status.ALREADY_EXISTS
        )
          throw new InvitationRequiredError()
        return partnersFailure(error)
      })
    if (!organization?.organizationId || !organization.inn) throw new GatewayError(503)
    if (organization.inn !== inn) throw new GatewayError(409)
    res.status(200).json({
      organizationId: organization.organizationId,
      inn,
      customerName: organization.customerName,
    })
  }

  /** Назначает филиал от имени менеджера из проверенного контекста запроса. */
  @Put('/v1/staff/employees/:employeeId/branch')
  async assignEmployeeBranch(
    @Param('employeeId') employeeId: string,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() body: components['schemas']['EmployeeBranchInput'],
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const { userId } = this.contexts.staff(req)
    const { branchId, revision } = await this.partners
      .assignEmployeeBranch(
        {
          actorUserId: userId,
          employeeId,
          branchId: body.branchId,
          expectedRevision: body.expectedRevision,
          idempotencyKey,
        },
        this.contexts.get(req),
      )
      .catch(partnersFailure)
    if (
      branchId !== body.branchId.toLowerCase() ||
      revision !== body.expectedRevision + 1 ||
      revision > 0xffffffff
    )
      throw new GatewayError(503)
    res.status(200).json({ branchId, revision })
  }

  @Get('/v1/partners/profile')
  async getOwnPartnerProfile(@Req() req: Request, @Res() res: Response): Promise<void> {
    const result = await this.partners
      .getUserProfile({ userId: this.identity(req).userId }, this.contexts.get(req))
      .catch(partnersFailure)
    if (!result.profile) throw new GatewayError(503)
    const { userId, contactEmail, phone, organization, canInvite } = result.profile
    res.status(200).json({
      userId,
      contactEmail,
      phone,
      organization: organization
        ? {
            organizationId: organization.organizationId,
            inn: organization.inn,
            customerName: organization.customerName,
          }
        : undefined,
      canInvite,
    })
  }
  @Post('/v1/partners/invitations/:invitationId')
  async createPartnerInvitation(
    @Param('invitationId') invitationId: string,
    @Body() body: { recipientEmail: string },
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const result = await this.partners
      .createInvitation(
        {
          actorUserId: this.identity(req).userId,
          recipientEmail: body.recipientEmail,
          idempotencyKey: invitationId,
        },
        this.contexts.get(req),
      )
      .catch((error: unknown) => partnersFailure(error, 503))
    this.sendInvitation(res, invitationId, result.invitation)
  }

  /** Передаёт роль из проверенного тела, идентификатор отправителя берёт только из сессии. */
  @Post('/v2/partners/invitations/:invitationId')
  async createRoleInvitation(
    @Param('invitationId') invitationId: string,
    @Body() body: components['schemas']['RoleInvitation'],
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const result = await this.partners
      .createRoleInvitation(
        {
          actorUserId: this.identity(req).userId,
          recipientEmail: body.recipientEmail,
          roleCode: body.roleCode,
          idempotencyKey: invitationId,
        },
        this.contexts.get(req),
      )
      .catch(partnersFailure)
    this.sendInvitation(res, invitationId.toLowerCase(), result.invitation)
  }

  /** Читает приглашение по подтверждённой личности без изменения членства. */
  @Get('/v1/partners/invitations/:invitationId')
  async checkPartnerInvitation(
    @Param('invitationId') invitationId: string,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const { userId, verifiedEmail } = this.identity(req)
    const result = await this.partners
      .checkInvitation({ userId, verifiedEmail, invitationId }, this.contexts.get(req))
      .catch(partnersFailure)
    this.sendInvitation(res, invitationId.toLowerCase(), result.invitation, 200)
  }

  /** Выдаёт только UUID и срок действия после проверки ответа Partners. */
  private sendInvitation(
    res: Response,
    invitationId: string,
    invitation: Invitation | undefined,
    httpStatus: 200 | 201 = 201,
  ) {
    if (!invitation?.expiresAt || invitation.invitationId !== invitationId)
      throw new GatewayError(503)
    const milliseconds =
      Number(invitation.expiresAt.seconds) * 1000 + Math.floor(invitation.expiresAt.nanos / 1000000)
    if (!Number.isFinite(milliseconds) || !Number.isFinite(new Date(milliseconds).getTime()))
      throw new GatewayError(503)
    res.status(httpStatus).json({
      invitationId: invitation.invitationId,
      expiresAt: new Date(milliseconds).toISOString(),
    })
  }
  @Patch('/v1/partners/invitations/:invitationId')
  async acceptPartnerInvitation(
    @Param('invitationId') invitationId: string,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const identity = this.identity(req)
    await this.partners
      .acceptInvitation(
        { actorUserId: identity.userId, verifiedEmail: identity.verifiedEmail, invitationId },
        this.contexts.get(req),
      )
      .catch(partnersFailure)
    res.status(204).end()
  }
  @Delete('/v1/partners/invitations/:invitationId')
  async revokePartnerInvitation(
    @Param('invitationId') invitationId: string,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    await this.partners
      .revokeInvitation(
        { actorUserId: this.identity(req).userId, invitationId },
        this.contexts.get(req),
      )
      .catch(partnersFailure)
    res.status(204).end()
  }
}
