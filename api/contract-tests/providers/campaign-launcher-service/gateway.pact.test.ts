import { createServer, type AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { Verifier } from '@pact-foundation/pact'
import { it, vi } from 'vitest'
import { readCampaignLauncherConfig } from '@server/shared/config/src'
import { createLauncherApp } from '@server/apps/campaign-launcher-service/src'
import { PARTNERS } from '@server/apps/campaign-launcher-service/src/application'
import type { GrpcPartners } from '@server/apps/campaign-launcher-service/src/infrastructure/grpc'
import {
  LAUNCHER_DATABASE,
  type LauncherDatabase,
} from '@server/apps/campaign-launcher-service/src/infrastructure/prisma'

const userId = '018f4ca0-f068-7762-8a00-000000004001'
const id = '018f4ca0-f068-7762-8a00-000000004005'

/** Выбирает локальный порт для настоящего сервиса. */
async function availablePort() {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as AddressInfo).port
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve()
    })
  })
  return port
}

/** Очищает только данные участника этого контракта. */
async function reset(db: LauncherDatabase) {
  await db.commandReceipt.deleteMany({ where: { actorId: userId } })
  await db.campaign.deleteMany({ where: { authorId: userId } })
}

it('004/T5, T10, T13 — Launcher выполняет операции Gateway', async () => {
  const databaseUrl = process.env['TEST_CAMPAIGN_LAUNCHER_DATABASE_URL']
  if (!databaseUrl || new URL(databaseUrl).pathname !== '/campaign_launcher_service_test')
    throw new Error('Нужна тестовая БД Launcher')
  const port = await availablePort()
  const config = readCampaignLauncherConfig({
    CAMPAIGN_LAUNCHER_DATABASE_URL: databaseUrl,
    CAMPAIGN_LAUNCHER_GRPC_PORT: String(port),
    NODE_ENV: 'test',
    LOG_LEVEL: 'error',
  })
  const service = await createLauncherApp({ ...config, http: { host: '127.0.0.1', port: 0 } })
  const db = service.app.get<LauncherDatabase>(LAUNCHER_DATABASE)
  const current = vi.spyOn(service.app.get<GrpcPartners>(PARTNERS), 'current')
  const author = {
    userId,
    manager: true,
    profile: {},
    permissions: [
      'my-campaigns.access',
      'campaigns.create',
      'campaigns.submit',
      'campaigns.approve',
      'campaigns.read',
      'campaigns.edit',
      'campaigns.delete',
    ],
  }
  async function prepare(registered = false) {
    await reset(db)
    current.mockResolvedValue(
      registered
        ? {
            ...author,
            organizationId: '018f4ca0-f068-7762-8a00-000000004007',
            profile: { inn: '012345678901' },
          }
        : author,
    )
  }
  async function personalDraft(registered = false) {
    await prepare(registered)
    await db.campaign.create({
      data: {
        id,
        authorId: userId,
        editorId: userId,
        proposal: { create: { title: 'Скидка' } },
        snapshot: { create: {} },
      },
    })
  }
  async function complete(pending = false) {
    await prepare(true)
    await db.campaign.create({
      data: {
        id,
        authorId: userId,
        editorId: userId,
        organizationId: '018f4ca0-f068-7762-8a00-000000004007',
        revision: pending ? 2 : 1,
        status: pending ? 'pending' : 'draft',
        proposal: {
          create: { title: 'Скидка', channel: 'online', activationUrl: 'https://example.test' },
        },
        snapshot: {
          create: {
            inn: '012345678901',
            phone: '+7 (999) 123-45-67',
            email: 'a@example.test',
            customerName: 'Организация',
            city: 'Москва',
            industry: 'Услуги',
            offerAccepted: true,
          },
        },
      },
    })
  }
  try {
    await service.listen()
    await new Verifier({
      provider: 'campaign-launcher-service',
      providerBaseUrl: await service.app.getUrl(),
      transports: [{ protocol: 'grpc', port }],
      pactUrls: [
        fileURLToPath(
          new URL(
            '../../../pacts/grpc/api-gateway-campaign-launcher-service.json',
            import.meta.url,
          ),
        ),
      ],
      stateHandlers: {
        'у менеджера отозвано право решения': async () => {
          await complete(true)
          current.mockResolvedValue({
            ...author,
            organizationId: '018f4ca0-f068-7762-8a00-000000004007',
            permissions: ['my-campaigns.access'],
          })
        },
        'возврат на доработку': () => complete(true),
        'согласование менеджером': () => complete(true),
        'отправка комплекта': () => complete(false),
        'первое изменение предложения': () => prepare(),
        'доступен личный черновик': () => personalDraft(),
        'автор личного черновика вступил в организацию': () => personalDraft(true),
      },
    }).verifyProvider()
  } finally {
    try {
      await reset(db)
    } finally {
      await service.close()
    }
  }
})
