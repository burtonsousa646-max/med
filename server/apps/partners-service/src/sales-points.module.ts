import { readFile } from 'node:fs/promises'
import { Module } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { Transport, type MicroserviceOptions } from '@nestjs/microservices'
import { ServerCredentials } from '@grpc/grpc-js'
import type { PartnersConfig } from '@platform/config'
import { protoPath, PROTO_LOADER_OPTIONS } from '@platform/contracts'
import { ResolvePlacementBranch, SalesPoints } from './application'
import {
  PrismaBranchRepository,
  PrismaSalesPointRepository,
  type PartnersDatabase,
} from './infrastructure/prisma'
import { SALES_POINT_CLIENTS, SalesPointsController } from './presentation'

/** Отдельный модуль не публикует профиль и приглашения на порту справочника. */
@Module({})
class SalesPointsModule {}

/** Использует существующий пул Partners и запускается только при полной настройке mTLS. */
export async function createSalesPointsServer(
  host: string,
  config: NonNullable<PartnersConfig['salesPoints']>,
  db: PartnersDatabase,
) {
  const [ca, cert, key] = await Promise.all([
    readFile(config.ca),
    readFile(config.cert),
    readFile(config.key),
  ])
  return NestFactory.createMicroservice<MicroserviceOptions>(
    {
      module: SalesPointsModule,
      controllers: [SalesPointsController],
      providers: [
        {
          provide: ResolvePlacementBranch,
          useValue: new ResolvePlacementBranch(new PrismaBranchRepository(db)),
        },
        { provide: SalesPoints, useValue: new SalesPoints(new PrismaSalesPointRepository(db)) },
        { provide: SALES_POINT_CLIENTS, useValue: config.clients },
      ],
    },
    {
      logger: false,
      abortOnError: false,
      transport: Transport.GRPC,
      options: {
        url: (host.includes(':') ? '[' + host + ']' : host) + ':' + String(config.port),
        package: 'platform.partners.v1',
        protoPath: protoPath('partners/v1/partners.proto'),
        loader: { ...PROTO_LOADER_OPTIONS, includeDirs: [...PROTO_LOADER_OPTIONS.includeDirs] },
        credentials: ServerCredentials.createSsl(
          ca,
          [{ cert_chain: cert, private_key: key }],
          true,
        ),
      },
    },
  )
}
