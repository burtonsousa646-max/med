import { createServer, type AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { Verifier } from '@pact-foundation/pact'
import { describe, expect, it } from 'vitest'
import { readPartnersConfig } from '@server/shared/config/src'
import { createPartnersApp } from '@server/apps/partners-service/src'
import {
  PARTNERS_DATABASE,
  type PartnersDatabase,
} from '@server/apps/partners-service/src/infrastructure/prisma'
import { PartnersGrpcClient } from '@server/apps/api-gateway/src/partners'
import { RequestScope } from '@server/apps/api-gateway/src/grpc'

async function availablePort() {
  const server = createServer()
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const port = (server.address() as AddressInfo).port
  await new Promise<void>((resolve, reject) =>
    server.close((error) => {
      if (error) reject(error)
      else resolve()
    }),
  )
  return port
}
const branchId = '018f4ca0-f068-7762-8a00-000000001011'
const idempotencyKey = '018f4ca0-f068-7762-8a00-000000001012'
const userId = '018f4ca0-f068-7762-8a00-000000001002'
const invitationId = '018f4ca0-f068-7762-8a00-000000001003'
const founderId = '018f4ca0-f068-7762-8a00-000000001004'
const organizationId = '018f4ca0-f068-7762-8a00-000000001005'
const email = 'person@example.test'
// Канонические коды статуса gRPC: чужой ресурс и отсутствие полномочий.
const grpcNotFound = 5
const grpcPermissionDenied = 7
describe('Partners выполняет контракты Gateway и Launcher', () => {
  it('возвращает профиль и исполняет команды приглашения', async () => {
    const databaseUrl = process.env['TEST_PARTNERS_DATABASE_URL']
    if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith('_test'))
      throw new Error('Требуется отдельная тестовая база Partners')
    const grpc = { host: '127.0.0.1', port: await availablePort() }
    const config = readPartnersConfig({
      PARTNERS_DATABASE_URL: databaseUrl,
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
    })
    const app = await createPartnersApp({ ...config, http: { host: '127.0.0.1', port: 0 }, grpc })
    const db = app.app.get<PartnersDatabase>(PARTNERS_DATABASE)
    async function reset() {
      await db.salesPointReceipt.deleteMany({ where: { organizationId } })
      await db.salesPoint.deleteMany({ where: { organizationId } })
      await db.employeeBranchAssignment.deleteMany({ where: { idempotencyKey } })
      await db.branch.deleteMany({ where: { id: branchId } })
      await db.invitation.deleteMany({ where: { OR: [{ id: invitationId }, { organizationId }] } })
      await db.userProfile.updateMany({
        where: { id: { in: [userId, founderId] } },
        data: { organizationId: null },
      })
      await db.organization.deleteMany({ where: { id: organizationId } })
      await db.userProfile.deleteMany({ where: { id: { in: [userId, founderId] } } })
      await db.userProfile.createMany({
        data: [
          {
            id: userId,
            registrationId: '018f4ca0-f068-7762-8a00-000000001006',
            registrationEmail: email,
          },
          {
            id: founderId,
            registrationId: '018f4ca0-f068-7762-8a00-000000001007',
            registrationEmail: 'founder@example.test',
          },
        ],
      })
    }
    async function organization(founder: string) {
      await db.organization.create({
        data: { id: organizationId, inn: '1234567890', firstRepresentativeId: founder },
      })
      await db.userProfile.update({ where: { id: founder }, data: { organizationId } })
    }
    async function invitation(creatorId: string) {
      await db.invitation.create({
        data: {
          id: invitationId,
          organizationId,
          creatorId,
          roleCode: 'partner-employee',
          recipientEmail: email,
          createdAt: new Date(),
          expiresAt: new Date(Date.now() + 86400000),
        },
      })
    }
    async function staff() {
      await reset()
      await db.userProfile.update({
        where: { id: userId },
        data: { roleCode: 'platform-manager-employee' },
      })
      await db.userProfile.update({
        where: { id: founderId },
        data: { roleCode: 'platform-branch-employee' },
      })
      await db.branch.create({ data: { id: branchId } })
    }
    try {
      await app.listen()
      await new Verifier({
        provider: 'partners-service',
        providerBaseUrl: await app.app.getUrl(),
        transports: [{ protocol: 'grpc', port: grpc.port }],
        pactUrls: [
          fileURLToPath(
            new URL(
              '../../../pacts/grpc/campaign-launcher-service-partners-service.json',
              import.meta.url,
            ),
          ),
          fileURLToPath(
            new URL('../../../pacts/grpc/api-gateway-partners-service.json', import.meta.url),
          ),
        ],
        stateHandlers: {
          'у менеджера есть активная точка': async () => {
            await reset()
            await organization(userId)
            await db.salesPoint.create({
              data: {
                id: '018f4ca0-f068-7762-8a00-000000001061',
                organizationId,
                name: 'Центр',
                address: 'Москва',
              },
            })
          },
          'менеджер и сотрудник без назначения существуют': staff,
          'сотруднику назначен филиал': async () => {
            await staff()
            await db.employeeBranchAssignment.create({
              data: {
                actorUserId: userId,
                employeeId: founderId,
                idempotencyKey,
                branchId,
                revision: 1,
              },
            })
          },
          'менеджер зарегистрировал организацию': async () => {
            await reset()
            await organization(userId)
          },
          'пользователю назначена роль сотрудника партнёра': async () => {
            await reset()
            await db.userProfile.update({
              where: { id: userId },
              data: { roleCode: 'partner-employee' },
            })
          },
          'профиль существует': async () => {
            await reset()
          },
          'первый представитель может пригласить': async () => {
            await reset()
            await organization(userId)
          },
          'приглашение ожидает получателя': async () => {
            await reset()
            await organization(founderId)
            await invitation(founderId)
          },
          'приглашение ожидает отзыва создателем': async () => {
            await reset()
            await organization(userId)
            await invitation(userId)
          },
        },
      }).verifyProvider()
      await reset()
      await organization(founderId)
      await invitation(founderId)
      const client = new PartnersGrpcClient(`${grpc.host}:${grpc.port}`, 3000)
      try {
        await expect(
          client.acceptInvitation(
            { actorUserId: userId, verifiedEmail: 'wrong@example.test', invitationId },
            new RequestScope(3000),
          ),
        ).rejects.toMatchObject({ code: grpcNotFound })
        await expect(
          client.revokeInvitation({ actorUserId: userId, invitationId }, new RequestScope(3000)),
        ).rejects.toMatchObject({ code: grpcNotFound })
        await expect(
          client.createInvitation(
            {
              actorUserId: userId,
              recipientEmail: email,
              idempotencyKey: '018f4ca0-f068-7762-8a00-000000001008',
            },
            new RequestScope(3000),
          ),
        ).rejects.toMatchObject({ code: grpcPermissionDenied })
      } finally {
        client.close()
      }
    } finally {
      await app.close()
    }
  })
})
