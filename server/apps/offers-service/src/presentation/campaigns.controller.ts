import { createHash } from 'node:crypto'
import { Inject, Controller } from '@nestjs/common'
import { RpcException, GrpcMethod } from '@nestjs/microservices'
import { status, type Metadata, type ServerUnaryCall } from '@grpc/grpc-js'
import {
  OfferType,
  type BatchGetCampaignOffersRequest,
  type BatchGetCampaignOffersResponse,
  type CampaignOffer,
} from '@platform/contracts/offers/v1/offers'
import { ReadCampaignOffers, type CabinetOffer } from '../application/read-campaign-offers.ts'
import { BatchError } from '../domain/campaign-keys.ts'

export const LAUNCHER_FINGERPRINTS = Symbol('LauncherFingerprints')

/** Дробная часть Timestamp всегда положительна, в том числе для времени до начала эпохи. */
function timestamp(micros: bigint) {
  const fraction = ((micros % 1000000n) + 1000000n) % 1000000n
  return { seconds: String((micros - fraction) / 1000000n), nanos: Number(fraction) * 1000 }
}

/** Возвращает поля CampaignOffer без внутренних сведений об источнике. */
function response(item: CabinetOffer): CampaignOffer {
  return {
    key: item.key,
    status: item.status,
    title: item.title,
    subtitle: item.subtitle ?? undefined,
    startsAt: timestamp(item.startsMicros),
    endsAt: 'date' in item.end ? { date: item.end.date } : { instant: timestamp(item.end.micros) },
    terms: item.terms,
    promoCode: item.promoCode,
    discountPercent: item.discountPercent,
    activationUrl: item.activationUrl ?? undefined,
    type: OfferType.OFFER_TYPE_PURCHASE_PROMO_CODE,
    visual: {
      visualId: item.visualId,
      offerId: item.key.offerId,
      layout: item.layout,
      background: item.background,
      colorScheme: item.colorScheme,
      logo: item.logo ?? undefined,
    },
    salesPointIds: item.salesPointIds,
  }
}

/** Исключает из ответа ключи запроса и сведения об ошибках PostgreSQL. */
function failure(error: unknown): never {
  if (error instanceof BatchError) {
    if (error.reason === 'invalid')
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: 'Некорректный набор ключей',
      })
    throw new RpcException({ code: status.NOT_FOUND, message: 'Комплект не найден' })
  }
  throw new RpcException({
    code: status.UNAVAILABLE,
    message: 'Чтение офферов временно недоступно',
  })
}

/** Публикуется только на порту с обязательной проверкой клиентского сертификата. */
@Controller()
export class CampaignsController {
  /** Отпечатки из конфигурации разрешают ротацию сертификата Launcher. */
  constructor(
    @Inject(LAUNCHER_FINGERPRINTS) private readonly fingerprints: ReadonlySet<string>,
    @Inject(ReadCampaignOffers) private readonly read: ReadCampaignOffers,
  ) {}

  /** Проверяет идентичность соединения до проверки ключей. Метаданные не участвуют в авторизации. */
  @GrpcMethod('OffersService', 'BatchGetCampaignOffers')
  async batchGetCampaignOffers(
    request: BatchGetCampaignOffersRequest,
    _metadata: Metadata,
    call: ServerUnaryCall<BatchGetCampaignOffersRequest, BatchGetCampaignOffersResponse>,
  ): Promise<BatchGetCampaignOffersResponse> {
    const auth = call.getAuthContext()
    const certificate = auth.sslPeerCertificate?.raw
    if (auth.transportSecurityType !== 'ssl' || !certificate)
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Требуется сертификат клиента',
      })
    const fingerprint = createHash('sha256').update(certificate).digest('hex')
    if (!this.fingerprints.has(fingerprint))
      throw new RpcException({ code: status.PERMISSION_DENIED, message: 'Чтение запрещено' })
    const items = await this.read.execute(request.keys).catch(failure)
    return { items: items.map(response) }
  }
}
