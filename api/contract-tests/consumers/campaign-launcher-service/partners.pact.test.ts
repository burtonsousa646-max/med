import { fileURLToPath } from 'node:url'
import { PactV4 } from '@pact-foundation/pact'
import { describe, expect, it } from 'vitest'
import { GrpcPartners } from '@server/apps/campaign-launcher-service/src/infrastructure/grpc'

const userId = '018f4ca0-f068-7762-8a00-000000001002'
const organizationId = '018f4ca0-f068-7762-8a00-000000001005'
const proto = fileURLToPath(new URL('../../../proto/partners/v1/partners.proto', import.meta.url))
const directory = fileURLToPath(new URL('../../../pacts/grpc', import.meta.url))

describe('004/T2 — Launcher → Partners', () => {
  it('читает организацию из профиля и проверяет права для её UUID', async () => {
    const pact = new PactV4({
      consumer: 'campaign-launcher-service',
      provider: 'partners-service',
      dir: directory,
    })
    for (const interaction of [
      {
        method: 'ResolveCampaignOrganization',
        request: { user_id: userId, inn: '1234567890' },
        response: { organization: { organization_id: organizationId, inn: '1234567890' } },
      },
      {
        method: 'GetUserProfile',
        request: { user_id: userId },
        response: {
          profile: {
            user_id: userId,
            organization: { organization_id: organizationId, inn: '1234567890' },
          },
        },
      },
      {
        method: 'GetUserAccess',
        request: { user_id: userId, organization_id: organizationId },
        response: {
          role_code: 'partner-manager',
          permissions: [
            'campaigns.approve',
            'campaigns.create',
            'campaigns.delete',
            'campaigns.edit',
            'campaigns.launch',
            'campaigns.read',
            'campaigns.submit',
            'my-campaigns.access',
            'organization.access',
            'organization.invite',
            'organization.points.manage',
          ],
        },
      },
    ]) {
      await pact
        .addSynchronousInteraction('Проверка доступа к черновику через ' + interaction.method)
        .given('менеджер зарегистрировал организацию')
        .usingPlugin({ plugin: 'protobuf', version: '0.8.1' })
        .withPluginContents(
          JSON.stringify({
            'pact:proto': proto,
            'pact:proto-service': 'PartnersService/' + interaction.method,
            'pact:content-type': 'application/protobuf',
            request: interaction.request,
            response: interaction.response,
          }),
          'application/grpc',
        )
        .startTransport('grpc', '127.0.0.1')
        .executeTest(async (transport) => {
          const client = new GrpcPartners('127.0.0.1:' + String(transport.port), 3000)
          try {
            if (interaction.method === 'ResolveCampaignOrganization') {
              expect(await client.resolveOrganization(userId, '1234567890')).toBe(organizationId)
            } else if (interaction.method === 'GetUserProfile') {
              expect((await client.profile(userId)).organization?.organizationId).toBe(
                organizationId,
              )
            } else {
              expect((await client.access(userId, organizationId)).permissions).toContain(
                'campaigns.read',
              )
            }
          } finally {
            client.onModuleDestroy()
          }
        })
    }
  })
})
