import { fileURLToPath } from 'node:url'
import { PactV4 } from '@pact-foundation/pact'
import { describe, expect, it } from 'vitest'
import { contractNotificationsClient } from '@server/apps/partners-service/test'

const dispatchId = '018f4ca0-f068-7762-8a00-000000000001'
const expiresAt = new Date(4102444800000)
const link = `https://partners.example.test/app/invitations/${dispatchId}`
const text = `Вас пригласили присоединиться к организации. Перейдите по ссылке: ${link}`
const directory = fileURLToPath(new URL('../../../pacts/grpc', import.meta.url))
const proto = fileURLToPath(
  new URL('../../../proto/notifications/v1/notifications.proto', import.meta.url),
)

describe('Контракт Partners → Notifications', () => {
  it('передаёт неизменные UUID приглашения, адрес, текст и срок', async () => {
    const pact = new PactV4({
      consumer: 'partners-service',
      provider: 'notifications-service',
      dir: directory,
    })
    await pact
      .addSynchronousInteraction('отправить приглашение по email')
      .given('новое поручение Partners может быть отправлено')
      .usingPlugin({ plugin: 'protobuf', version: '0.8.1' })
      .withPluginContents(
        JSON.stringify({
          'pact:proto': proto,
          'pact:proto-service': 'NotificationsService/SendNotification',
          'pact:content-type': 'application/protobuf',
          request: {
            dispatch_id: dispatchId,
            text,
            email: 'colleague@example.test',
            channels: ['NOTIFICATION_CHANNEL_EMAIL'],
            expires_at: { seconds: '4102444800', nanos: 0 },
            retry_attempt_ids: [],
          },
          response: {
            dispatch_id: dispatchId,
            results: [
              {
                channel: 'NOTIFICATION_CHANNEL_EMAIL',
                status: 'SUBMISSION_STATUS_SENT',
                retryable: false,
              },
            ],
          },
        }),
        'application/grpc',
      )
      .startTransport('grpc', '127.0.0.1')
      .executeTest(async (transport) => {
        const client = contractNotificationsClient(transport.port)
        try {
          const result = await client.send(dispatchId, 'colleague@example.test', text, expiresAt)
          expect(result.dispatchId).toBe(dispatchId)
          expect(result.results[0]?.status).toBe('SUBMISSION_STATUS_SENT')
        } finally {
          client.close()
        }
      })
  })
})
