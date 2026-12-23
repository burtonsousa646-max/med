import { readFileSync } from 'node:fs'
import {
  credentials,
  makeGenericClientConstructor,
  status,
  type ChannelCredentials,
  type ServiceDefinition,
} from '@grpc/grpc-js'
import { loadSync } from '@grpc/proto-loader'
import type { OffersConfig } from '@platform/config'
import { protoPath, PROTO_LOADER_OPTIONS } from '@platform/contracts'
import type { PlatformLogger } from '@platform/logger'
import {
  DirectoryUnavailable,
  type PartnersDirectory,
  type Selection,
} from '../../application/ports'
import type { DirectoryClient, Unary } from './directory.types.ts'
import { organizationView } from './view.ts'

/** Использует общий загрузчик protobuf и запрещает повторные вызовы на уровне канала. */
function connect(target: string, channel: ChannelCredentials) {
  const definitions = loadSync(protoPath('partners/v1/partners.proto'), {
    ...PROTO_LOADER_OPTIONS,
    includeDirs: [...PROTO_LOADER_OPTIONS.includeDirs],
  })
  const service = definitions['platform.partners.v1.PartnersService'] as ServiceDefinition
  const Client = makeGenericClientConstructor(service, 'PartnersService')
  return new Client(target, channel, { 'grpc.enable_retries': 0 }) as unknown as DirectoryClient
}

/** Один канал mTLS обслуживает чтение справочника на протяжении жизни Offers. */
export class GrpcDirectory implements PartnersDirectory {
  private readonly client?: DirectoryClient

  /** В рабочем процессе клиент удостоверяется отдельным сертификатом Offers. */
  constructor(
    private readonly config: OffersConfig['salesPoints'],
    private readonly logger: Pick<PlatformLogger, 'event'>,
    transport?: ChannelCredentials,
  ) {
    if (!config) return
    const channel =
      transport ??
      credentials.createSsl(
        readFileSync(config.ca),
        readFileSync(config.key),
        readFileSync(config.cert),
      )
    this.client = connect(config.target, channel)
  }

  /** Ограничивает ожидание бюджетом запроса и скрывает детали транспортной ошибки. */
  private async call<I, O, T>(
    method: string,
    rpc: Unary<I, O> | undefined,
    request: I,
    until: number,
    map: (response: O) => T,
  ): Promise<T> {
    const started = Date.now()
    let code: status = status.UNAVAILABLE
    try {
      if (!this.config || !this.client || !rpc) throw new DirectoryUnavailable()
      const deadline = Math.min(until, started + this.config.timeoutMs)
      if (!Number.isFinite(deadline) || deadline <= started) {
        code = status.DEADLINE_EXCEEDED
        throw new DirectoryUnavailable()
      }
      const result = await new Promise<O>((resolve, reject) => {
        rpc.call(this.client, request, { deadline }, (error, response) => {
          if (error || !response) {
            code = error?.code ?? status.UNAVAILABLE
            reject(new DirectoryUnavailable())
          } else resolve(response)
        })
      })
      const value = map(result)
      code = status.OK
      return value
    } catch {
      throw new DirectoryUnavailable()
    } finally {
      this.logger.event('request', {
        provider: 'partners-service',
        method,
        status: code,
        durationMs: Date.now() - started,
      })
    }
  }

  /** Одним вызовом читает организацию и только сохранённый выбор, без фильтра активности. */
  read(selection: Selection, deadline: number) {
    const request = {
      organizationId: selection.organizationId.toLowerCase(),
      salesPointIds: selection.salesPointIds.map((id) => id.toLowerCase()),
    }
    return this.call(
      'GetOfferOrganization',
      this.client?.getOfferOrganization,
      request,
      deadline,
      (result) => organizationView(request, result),
    )
  }

  /** Отключённая точка принадлежит организации, но недоступна для новой кампании. */
  check(organizationId: string, salesPointId: string, deadline: number) {
    return this.call(
      'CheckSalesPointOrganization',
      this.client?.checkSalesPointOrganization,
      { organizationId, salesPointId },
      deadline,
      ({ belongsToOrganization, isActive }) => ({ belongsToOrganization, isActive }),
    )
  }

  /** Освобождает HTTP/2-соединение при остановке модуля Nest. */
  onModuleDestroy() {
    this.client?.close()
  }
}
