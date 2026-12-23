import 'reflect-metadata'
import { readFile } from 'node:fs/promises'
import { ServerCredentials } from '@grpc/grpc-js'
import { NestFactory } from '@nestjs/core'
import { Transport, type MicroserviceOptions } from '@nestjs/microservices'
import { ExpressAdapter } from '@nestjs/platform-express'
import type { OffersConfig } from '@platform/config'
import { protoPath, PROTO_LOADER_OPTIONS } from '@platform/contracts'
import { HealthState } from '@platform/health'
import { createPlatformLogger } from '@platform/logger'
import { OffersModule, SERVICE_NAME } from './offers.module.ts'
import {
  OFFERS_DATABASE,
  probeDatabase,
  type OffersDatabase,
} from './infrastructure/prisma/database.ts'

/** Создаёт приложение и стандартные HTTP и gRPC проверки готовности. */
export async function createOffersApp(config: OffersConfig) {
  const logger = createPlatformLogger({
    service: SERVICE_NAME,
    version: config.version,
    env: config.env,
    level: config.logLevel,
  })
  const app = await NestFactory.create(OffersModule.forRoot(config, logger), new ExpressAdapter(), {
    logger,
    abortOnError: false,
  })
  const grpcHost = config.grpc.host.includes(':') ? `[${config.grpc.host}]` : config.grpc.host
  const loader = { ...PROTO_LOADER_OPTIONS, includeDirs: [...PROTO_LOADER_OPTIONS.includeDirs] }

  // На открытом порту загружается только описание health. RPC кабинета здесь отсутствует.
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.GRPC,
    options: {
      url: grpcHost + ':' + String(config.grpc.port),
      package: 'grpc.health.v1',
      protoPath: protoPath('grpc/health/v1/health.proto'),
      loader,
    },
  })

  const database = app.get<OffersDatabase>(OFFERS_DATABASE)
  const health = app.get(HealthState)
  let timer: ReturnType<typeof setTimeout> | undefined
  let probe: Promise<void> | undefined
  let closing: Promise<void> | undefined

  /** Один активный запрос на проверку, включая периоды недоступности PostgreSQL. */
  function checkReadiness(): void {
    if (closing) return
    probe = probeDatabase(database)
      .then(
        () => {
          health.markReady()
        },
        () => {
          if (health.isReady()) logger.event('failure', {}, 'warn')
          health.markNotReady()
        },
      )
      .finally(() => {
        if (!closing) {
          timer = setTimeout(checkReadiness, 1000)
          timer.unref()
        }
      })
  }

  /** Снимает готовность перед остановкой и освобождает пул PostgreSQL. */
  function close(): Promise<void> {
    closing ??= Promise.resolve().then(async () => {
      health.beginShutdown()
      clearTimeout(timer)
      try {
        await app.close()
      } finally {
        await probe
        await database.$disconnect()
      }
    })
    return closing
  }

  /** Открывает транспорты, после чего проверяет доступность базы. */
  async function listen(): Promise<void> {
    try {
      if (config.cabinet) {
        const { ca, cert, key, port } = config.cabinet
        const credentials = ServerCredentials.createSsl(
          await readFile(ca),
          [{ cert_chain: await readFile(cert), private_key: await readFile(key) }],
          true,
        )
        app.connectMicroservice<MicroserviceOptions>({
          transport: Transport.GRPC,
          options: {
            url: grpcHost + ':' + String(port),
            package: 'platform.offers.v1',
            protoPath: protoPath('offers/v1/offers.proto'),
            loader,
            credentials,
          },
        })
      }
      await app.startAllMicroservices()
      await app.listen(config.http.port, config.http.host)
      checkReadiness()
    } catch (error) {
      await close()
      throw error
    }
  }

  return { app, listen, close }
}
