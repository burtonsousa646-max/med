import { Module, type DynamicModule } from '@nestjs/common'
import type { CampaignLauncherConfig } from '@platform/config'
import { HealthModule } from '@platform/health'
import { DraftOperations, DRAFTS, PARTNERS, type Drafts, type Partners } from './application'
import { GrpcPartners } from './infrastructure/grpc'
import {
  createDatabase,
  LAUNCHER_DATABASE,
  PrismaDrafts,
  type LauncherDatabase,
} from './infrastructure/prisma'
import { DraftController } from './presentation'

export const SERVICE_NAME = 'campaign-launcher-service'

/** Связывает сценарии с БД Launcher и действующим API Partners. */
@Module({})
export class LauncherModule {
  /** Создаёт пул и каналы Partners на приложение. */
  static forRoot(config: CampaignLauncherConfig): DynamicModule {
    return {
      module: LauncherModule,
      imports: [HealthModule.register({ serviceName: SERVICE_NAME })],
      controllers: [DraftController],
      providers: [
        {
          provide: LAUNCHER_DATABASE,
          useFactory: () => createDatabase(config.databaseUrl, config.databaseTimeoutMs),
        },
        {
          provide: PARTNERS,
          useFactory: () =>
            new GrpcPartners(config.partnersTarget, config.partnersTimeoutMs, config.salesPoints),
        },
        {
          provide: DRAFTS,
          inject: [LAUNCHER_DATABASE],
          useFactory: (db: LauncherDatabase) => new PrismaDrafts(db),
        },
        {
          provide: DraftOperations,
          inject: [PARTNERS, DRAFTS],
          useFactory: (partners: Partners, db: Drafts) => new DraftOperations(partners, db),
        },
      ],
    }
  }
}
