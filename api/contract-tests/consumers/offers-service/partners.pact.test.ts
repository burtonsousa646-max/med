import { fileURLToPath } from 'node:url'
import { PactV4 } from '@pact-foundation/pact'
import { expect, it } from 'vitest'
import { pactDirectory } from '@server/apps/offers-service/test'

const organizationId = '018f4ca0-f068-7762-8a00-000000008061'
const salesPointId = '018f4ca0-f068-7762-8a00-000000008062'
const proto = fileURLToPath(new URL('../../../proto/partners/v1/partners.proto', import.meta.url))
const dir = fileURLToPath(new URL('../../../pacts/grpc', import.meta.url))

/** Контракт отличает карточку для выдачи от результата проверки доступности точки. */
it('008/T6 — читает публичные поля и независимо проверяет активность', async () => {
  const pact = new PactV4({ consumer: 'offers-service', provider: 'partners-service', dir })
  const organization = {
    organization_id: organizationId,
    inn: '7707083893',
    name: 'Магазин',
    website: 'https://example.test',
  }
  const point = { sales_point_id: salesPointId, name: 'Центр', address: 'Москва' }
  for (const interaction of [
    {
      method: 'GetOfferOrganization',
      request: { organization_id: organizationId, sales_point_ids: [salesPointId] },
      response: { organization, sales_points: [point] },
    },
    {
      method: 'CheckSalesPointOrganization',
      request: { organization_id: organizationId, sales_point_id: salesPointId },
      response: { belongs_to_organization: true, is_active: true },
    },
  ]) {
    await pact
      .addSynchronousInteraction('Данные выбранной точки через ' + interaction.method)
      .given('организация с сайтом и активной точкой')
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
      .executeTest(async ({ port }) => {
        const client = pactDirectory(port)
        try {
          const deadline = Date.now() + 3000
          if (interaction.method === 'GetOfferOrganization') {
            expect(
              await client.read({ organizationId, salesPointIds: [salesPointId] }, deadline),
            ).toStrictEqual({
              organization: {
                organizationId,
                inn: organization.inn,
                name: organization.name,
                website: organization.website,
              },
              salesPoints: [{ salesPointId, name: point.name, address: point.address }],
            })
          } else {
            expect(await client.check(organizationId, salesPointId, deadline)).toEqual({
              belongsToOrganization: true,
              isActive: true,
            })
          }
        } finally {
          client.onModuleDestroy()
        }
      })
  }
})
