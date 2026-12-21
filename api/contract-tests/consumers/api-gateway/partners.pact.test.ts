import { verifyEmptyResponse } from './empty-response.ts'
import { fileURLToPath } from 'node:url'
import { PactV4 } from '@pact-foundation/pact'
import { describe, expect, it } from 'vitest'
import { PartnersGrpcClient } from '@server/apps/api-gateway/src/partners'
import { RequestScope } from '@server/apps/api-gateway/src/grpc'

const directory = fileURLToPath(new URL('../../../pacts/grpc', import.meta.url))
const proto = fileURLToPath(new URL('../../../proto/partners/v1/partners.proto', import.meta.url))
const employeeId = '018f4ca0-f068-7762-8a00-000000001004'
const email = 'person@example.test'
const branchId = '018f4ca0-f068-7762-8a00-000000001011'
const idempotencyKey = '018f4ca0-f068-7762-8a00-000000001012'
const userId = '018f4ca0-f068-7762-8a00-000000001002'
const invitationId = '018f4ca0-f068-7762-8a00-000000001003'

describe('Контракт Gateway → Partners', () => {
  it('вызывает операции профиля, приглашений и точек продаж', async () => {
    const pact = new PactV4({
      consumer: 'api-gateway',
      provider: 'partners-service',
      dir: directory,
    })
    const salesPointId = '018f4ca0-f068-7762-8a00-000000001061'
    const text = { name: 'Центр', address: 'Москва' }
    const choice = { sales_point_id: salesPointId, ...text }
    const point = { ...choice, is_active: true, revision: 1 }
    const state = 'у менеджера есть активная точка'
    const list = { actorUserId: userId, limit: 20 }
    const request = { actor_user_id: userId, limit: 20 }
    const command = { actor_user_id: userId, idempotency_key: idempotencyKey, ...text }
    const interactions = [
      {
        name: 'получить справочник с версиями',
        state,
        method: 'ListOrganizationSalesPoints',
        request,
        response: { items: [point] },
        call: (client: PartnersGrpcClient) =>
          client.listOrganizationSalesPoints(list, new RequestScope(3000)),
      },
      {
        name: 'выбрать активную точку кампании',
        state,
        method: 'ListCampaignSalesPoints',
        request,
        response: { items: [choice] },
        call: (client: PartnersGrpcClient) =>
          client.listCampaignSalesPoints(list, new RequestScope(3000)),
      },
      {
        name: 'создать точку',
        state: 'менеджер зарегистрировал организацию',
        method: 'CreateSalesPoint',
        request: command,
        response: { point: { ...point, sales_point_id: "matching(type, '" + salesPointId + "')" } },
        call: (client: PartnersGrpcClient) =>
          client.createSalesPoint(
            { actorUserId: userId, idempotencyKey, ...text },
            new RequestScope(3000),
          ),
      },
      {
        name: 'изменить адрес точки',
        state,
        method: 'UpdateSalesPoint',
        request: {
          ...command,
          sales_point_id: salesPointId,
          address: 'Казань',
          expected_revision: 1,
          is_active: true,
        },
        response: { point: { ...point, address: 'Казань', revision: 2 } },
        call: (client: PartnersGrpcClient) =>
          client.updateSalesPoint(
            {
              actorUserId: userId,
              idempotencyKey,
              ...text,
              salesPointId,
              address: 'Казань',
              expectedRevision: 1,
              isActive: true,
            },
            new RequestScope(3000),
          ),
      },
      {
        name: 'получить организацию при повторе регистрации по ИНН',
        state: 'менеджер зарегистрировал организацию',
        method: 'ResolveCampaignOrganization',
        request: { user_id: userId, inn: '1234567890' },
        response: {
          organization: {
            organization_id: '018f4ca0-f068-7762-8a00-000000001005',
            inn: '1234567890',
          },
        },
        call: (client: PartnersGrpcClient) =>
          client.resolveCampaignOrganization({ userId, inn: '1234567890' }, new RequestScope(3000)),
      },
      {
        name: 'назначить филиал сотруднику',
        state: 'менеджер и сотрудник без назначения существуют',
        method: 'AssignEmployeeBranch',
        request: {
          actor_user_id: userId,
          employee_id: employeeId,
          branch_id: branchId,
          expected_revision: 0,
          idempotency_key: idempotencyKey,
        },
        response: { branch_id: branchId, revision: 1 },
        call: (client: PartnersGrpcClient) =>
          client.assignEmployeeBranch(
            { actorUserId: userId, employeeId, branchId, expectedRevision: 0, idempotencyKey },
            new RequestScope(3000),
          ),
      },
      {
        name: 'прочитать филиал сотрудника',
        state: 'сотруднику назначен филиал',
        method: 'GetUserAccess',
        request: { user_id: employeeId },
        response: { role_code: 'platform-branch-employee', branch_id: branchId },
        call: (client: PartnersGrpcClient) =>
          client.getUserAccess({ userId: employeeId }, new RequestScope(3000)),
      },
      {
        name: 'прочитать действующую роль пользователя',
        state: 'пользователю назначена роль сотрудника партнёра',
        method: 'GetUserAccess',
        request: { user_id: userId },
        response: { role_code: 'partner-employee' },
        call: (client: PartnersGrpcClient) =>
          client.getUserAccess({ userId }, new RequestScope(3000)),
      },
      {
        name: 'прочитать профиль',
        state: 'профиль существует',
        method: 'GetUserProfile',
        request: { user_id: userId },
        response: { profile: { user_id: userId, can_invite: false } },
        call: (client: PartnersGrpcClient) =>
          client.getUserProfile({ userId }, new RequestScope(3000)),
      },
      {
        name: 'проверить приглашение без принятия',
        state: 'приглашение ожидает получателя',
        method: 'CheckInvitation',
        request: { user_id: userId, verified_email: email, invitation_id: invitationId },
        response: {
          invitation: {
            invitation_id: invitationId,
            expires_at: { seconds: "matching(type, '1800000000')", nanos: 'matching(type, 0)' },
          },
        },
        call: (client: PartnersGrpcClient) =>
          client.checkInvitation(
            { userId, verifiedEmail: email, invitationId },
            new RequestScope(3000),
          ),
      },
      {
        name: 'создать приглашение',
        state: 'первый представитель может пригласить',
        method: 'CreateInvitation',
        request: { actor_user_id: userId, recipient_email: email, idempotency_key: invitationId },
        response: {
          invitation: {
            invitation_id: invitationId,
            expires_at: { seconds: "matching(type, '1800000000')", nanos: 'matching(type, 0)' },
          },
        },
        call: (client: PartnersGrpcClient) =>
          client.createInvitation(
            { actorUserId: userId, recipientEmail: email, idempotencyKey: invitationId },
            new RequestScope(3000),
          ),
      },
      {
        name: 'создать приглашение с ролью сотрудника партнёра',
        state: 'первый представитель может пригласить',
        method: 'CreateRoleInvitation',
        request: {
          actor_user_id: userId,
          recipient_email: email,
          idempotency_key: invitationId,
          role_code: 'partner-employee',
        },
        response: {
          invitation: {
            invitation_id: invitationId,
            expires_at: { seconds: "matching(type, '1800000000')", nanos: 'matching(type, 0)' },
          },
        },
        call: (client: PartnersGrpcClient) =>
          client.createRoleInvitation(
            {
              actorUserId: userId,
              recipientEmail: email,
              idempotencyKey: invitationId,
              roleCode: 'partner-employee',
            },
            new RequestScope(3000),
          ),
      },
      {
        name: 'принять приглашение',
        state: 'приглашение ожидает получателя',
        method: 'AcceptInvitation',
        request: { actor_user_id: userId, verified_email: email, invitation_id: invitationId },
        response: {},
        call: (client: PartnersGrpcClient) =>
          client.acceptInvitation(
            { actorUserId: userId, verifiedEmail: email, invitationId },
            new RequestScope(3000),
          ),
      },
      {
        name: 'отозвать приглашение',
        state: 'приглашение ожидает отзыва создателем',
        method: 'RevokeInvitation',
        request: { actor_user_id: userId, invitation_id: invitationId },
        response: {},
        call: (client: PartnersGrpcClient) =>
          client.revokeInvitation({ actorUserId: userId, invitationId }, new RequestScope(3000)),
      },
    ]
    for (const item of interactions) {
      const transport = pact
        .addSynchronousInteraction(item.name)
        .given(item.state)
        .usingPlugin({ plugin: 'protobuf', version: '0.8.1' })
        .withPluginContents(
          JSON.stringify({
            'pact:proto': proto,
            'pact:proto-service': `PartnersService/${item.method}`,
            'pact:content-type': 'application/protobuf',
            request: item.request,
            response: item.response,
          }),
          'application/grpc',
        )
        .startTransport('grpc', '127.0.0.1')
      const execute = async (port: number) => {
        const client = new PartnersGrpcClient('127.0.0.1:' + String(port), 3000)
        try {
          expect(await item.call(client)).toBeDefined()
        } finally {
          client.close()
        }
      }
      if (Object.keys(item.response).length === 0) {
        await verifyEmptyResponse(transport, directory, execute)
      } else await transport.executeTest(async ({ port }) => execute(port))
    }
  })
})
