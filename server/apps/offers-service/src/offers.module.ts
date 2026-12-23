import type { PlatformLogger } from '@platform/logger'
import { PARTNERS_DIRECTORY } from './application/ports'
import { GrpcDirectory } from './infrastructure/grpc'
import { Module, type DynamicModule } from '@nestjs/common'
import type { OffersConfig } from '@platform/config'
import { HealthModule } from '@platform/health'
import { ReadCampaignOffers } from './application/read-campaign-offers.ts'
import {
  createDatabase,
  OFFERS_DATABASE,
  type OffersDatabase,
} from './infrastructure/prisma/database.ts'
import { PrismaCampaignReader } from './infrastructure/prisma/campaign-reader.ts'
import { CampaignsController, LAUNCHER_FINGERPRINTS } from './presentation/campaigns.controller.ts'

export const SERVICE_NAME = 'offers-service'

/** Связывает проверку готовности и чтение кабинета с единым пулом Offers. */
@Module({})
export class OffersModule {
  /** Без защищённого транспорта не регистрирует контроллер кабинета. */
  static forRoot(config: OffersConfig, logger: PlatformLogger): DynamicModule {
    const { cabinet } = config
    return {
      module: OffersModule,
      imports: [HealthModule.register({ serviceName: SERVICE_NAME })],
      controllers: cabinet ? [CampaignsController] : [],
      providers: [
        {
          provide: PARTNERS_DIRECTORY,
          useFactory: () => new GrpcDirectory(config.salesPoints, logger),
        },
        {
          provide: OFFERS_DATABASE,
          useFactory: () => createDatabase(config.databaseUrl, config.databaseTimeoutMs),
        },
        ...(cabinet
          ? [
              { provide: LAUNCHER_FINGERPRINTS, useValue: cabinet.fingerprints },
              {
                provide: ReadCampaignOffers,
                inject: [OFFERS_DATABASE],
                useFactory: (db: OffersDatabase) =>
                  new ReadCampaignOffers(cabinet.sourceId, new PrismaCampaignReader(db)),
              },
            ]
          : []),
      ],
    }
  }
}
