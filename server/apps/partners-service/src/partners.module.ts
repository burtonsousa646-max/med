import { Module, type DynamicModule } from '@nestjs/common'
import type { PartnersConfig } from '@platform/config'
import { HealthModule } from '@platform/health'
import {
  AssignEmployeeBranch,
  PointDirectory,
  Invitations,
  EnsureUserProfile,
  GetUserAccess,
  GetUserProfile,
  ResolveCampaignOrganization,
} from './application'
import {
  createDatabase,
  PARTNERS_DATABASE,
  PrismaBranchRepository,
  PrismaPointDirectory,
  PrismaInvitations,
  PrismaProfileRepository,
  type PartnersDatabase,
} from './infrastructure/prisma'
import { InvitationController, ProfileController, PointDirectoryController } from './presentation'
import { GrpcNotifications } from './infrastructure/grpc/notifications.ts'
import { InvitationDeliveryWorker } from './application/invitation-delivery.ts'

export const SERVICE_NAME = 'partners-service'

/** Подключает сценарии профиля к собственной базе сервиса. */
@Module({})
export class PartnersModule {
  static forRoot(config: PartnersConfig): DynamicModule {
    return {
      module: PartnersModule,
      imports: [HealthModule.register({ serviceName: SERVICE_NAME })],
      controllers: [ProfileController, InvitationController, PointDirectoryController],
      providers: [
        {
          provide: PointDirectory,
          inject: [PARTNERS_DATABASE],
          useFactory: (db: PartnersDatabase) => new PointDirectory(new PrismaPointDirectory(db)),
        },
        {
          provide: AssignEmployeeBranch,
          inject: [PARTNERS_DATABASE],
          useFactory: (db: PartnersDatabase) =>
            new AssignEmployeeBranch(new PrismaBranchRepository(db)),
        },
        {
          provide: Invitations,
          inject: [PARTNERS_DATABASE],
          useFactory: (db: PartnersDatabase) =>
            new Invitations(new PrismaInvitations(db, undefined, config.invitationOrigin)),
        },
        { provide: GrpcNotifications, useFactory: () => new GrpcNotifications(config) },
        {
          provide: InvitationDeliveryWorker,
          inject: [PARTNERS_DATABASE, GrpcNotifications],
          useFactory: (db: PartnersDatabase, notifications: GrpcNotifications) =>
            new InvitationDeliveryWorker(db, notifications, config),
        },
        { provide: PARTNERS_DATABASE, useFactory: () => createDatabase(config) },
        {
          provide: PrismaProfileRepository,
          inject: [PARTNERS_DATABASE],
          useFactory: (db: PartnersDatabase) => new PrismaProfileRepository(db),
        },
        {
          provide: EnsureUserProfile,
          inject: [PrismaProfileRepository],
          useFactory: (repo: PrismaProfileRepository) => new EnsureUserProfile(repo),
        },
        {
          provide: ResolveCampaignOrganization,
          inject: [PrismaProfileRepository],
          useFactory: (repo: PrismaProfileRepository) => new ResolveCampaignOrganization(repo),
        },
        {
          provide: GetUserAccess,
          inject: [PrismaProfileRepository],
          useFactory: (repo: PrismaProfileRepository) => new GetUserAccess(repo),
        },
        {
          provide: GetUserProfile,
          inject: [PrismaProfileRepository],
          useFactory: (repo: PrismaProfileRepository) => new GetUserProfile(repo),
        },
      ],
    }
  }
}
