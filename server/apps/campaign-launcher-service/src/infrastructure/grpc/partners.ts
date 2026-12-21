import { readFileSync } from 'node:fs'
import type { CampaignLauncherConfig } from '@platform/config'
import { ClientGrpcProxy } from '@nestjs/microservices'
import { credentials, status } from '@grpc/grpc-js'
import { firstValueFrom, timeout } from 'rxjs'
import { PROTO_LOADER_OPTIONS, protoPath } from '@platform/contracts'
import type { PartnersServiceClient } from '@platform/contracts/partners/v1/partners'
import type { Partners } from '../../application'
import { DraftError, uuid, type Actor } from '../../domain'

/** Читает профиль и затем проверяет полномочия именно в найденной организации. */
export class GrpcPartners implements Partners {
  private readonly points?: ClientGrpcProxy
  private readonly pointsClient?: PartnersServiceClient
  private readonly proxy: ClientGrpcProxy
  private readonly client: PartnersServiceClient

  /** Проверка точек доступна только по отдельному каналу mTLS. */
  constructor(
    target: string,
    private readonly timeoutMs: number,
    points?: CampaignLauncherConfig['salesPoints'],
  ) {
    const options = {
      package: 'platform.partners.v1',
      protoPath: protoPath('partners/v1/partners.proto'),
      loader: { ...PROTO_LOADER_OPTIONS, includeDirs: [...PROTO_LOADER_OPTIONS.includeDirs] },
    }
    this.proxy = new ClientGrpcProxy({ ...options, url: target })
    if (points) {
      this.points = new ClientGrpcProxy({
        ...options,
        url: points.target,
        credentials: credentials.createSsl(
          readFileSync(points.ca),
          readFileSync(points.key),
          readFileSync(points.cert),
        ),
      })
      this.pointsClient = this.points.getService<PartnersServiceClient>('PartnersService')
    }
    this.client = this.proxy.getService<PartnersServiceClient>('PartnersService')
  }

  /** Чужая и отсутствующая точки неразличимы. Отказ справочника не означает деактивацию. */
  async activePoint(organizationId: string, salesPointId: string) {
    if (!this.pointsClient) throw new Error('Справочник точек не настроен')
    const client = this.pointsClient
    try {
      const result = await firstValueFrom(
        client
          .checkSalesPointOrganization({ organizationId, salesPointId })
          .pipe(timeout(this.timeoutMs)),
      )
      return result.belongsToOrganization && result.isActive
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === status.NOT_FOUND)
        return false
      throw error
    }
  }

  /** Запрашивает профиль без клиентских данных. */
  async profile(userId: string) {
    const { profile } = await firstValueFrom(
      this.client.getUserProfile({ userId }).pipe(timeout(this.timeoutMs)),
    )
    if (!profile || profile.userId !== userId) throw new Error('Некорректный ответ Partners')
    return profile
  }

  /** Проверяет текущее членство и права без кеша. */
  async access(userId: string, organizationId?: string) {
    return firstValueFrom(
      this.client.getUserAccess({ userId, organizationId }).pipe(timeout(this.timeoutMs)),
    )
  }

  /** Ошибка зависимости не превращается в доступ без организации. */
  async current(userId: string): Promise<Actor> {
    try {
      const { organization, phone, contactEmail } = await this.profile(userId)
      const organizationId = organization && uuid(organization.organizationId)
      const { permissions, roleCode } = await this.access(userId, organizationId)
      return {
        userId,
        permissions,
        manager: roleCode === 'partner-manager',
        ...(organizationId && { organizationId }),
        profile: {
          ...(phone && { phone }),
          ...(contactEmail && { email: contactEmail }),
          ...(organization?.inn && { inn: organization.inn }),
          ...(organization?.customerName && { customerName: organization.customerName }),
        },
      }
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error) {
        if (error.code === status.NOT_FOUND) throw new DraftError('missing')
        if (error.code === status.PERMISSION_DENIED) throw new DraftError('forbidden')
      }
      throw new Error('Проверка доступа недоступна', { cause: error })
    }
  }

  /** Возвращает только подтверждённую организацию с запрошенным ИНН. */
  async resolveOrganization(userId: string, inn: string) {
    const { organization } = await firstValueFrom(
      this.client.resolveCampaignOrganization({ userId, inn }).pipe(timeout(this.timeoutMs)),
    ).catch((error: unknown) => {
      if (error && typeof error === 'object' && 'code' in error) {
        if (error.code === status.ALREADY_EXISTS) throw new DraftError('invitation_required')
        if (error.code === status.NOT_FOUND) throw new DraftError('missing')
        if (error.code === status.PERMISSION_DENIED) throw new DraftError('forbidden')
      }
      throw new Error('Регистрация организации недоступна', { cause: error })
    })
    if (!organization?.organizationId || !organization.inn)
      throw new Error('Неполный ответ Partners')
    if (organization.inn !== inn) throw new DraftError('conflict')
    return uuid(organization.organizationId)
  }

  /** Освобождает канал при остановке сервиса. */
  onModuleDestroy() {
    this.points?.close()
    this.proxy.close()
  }
}
