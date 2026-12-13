import { PactV3 } from '@pact-foundation/pact'
import { createApi } from '../../../../web/packages/api-client/src/client'
import type { paths } from '../../../../web/packages/api-client/src/generated/platform'
import { fetchFeatureFlags } from '../../../../web/apps/partners-app/host/src/api/feature-flags'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const directory = fileURLToPath(new URL('../../../pacts/http', import.meta.url))

describe('Контракт кабинета с Gateway', () => {
  it('получает набор флагов кабинета', async () => {
    const pact = new PactV3({ consumer: 'partners-app', provider: 'api-gateway', dir: directory })
    await pact
      .given('флаги кабинета доступны')
      .uponReceiving('запрос флагов кабинета')
      .withRequest({ method: 'GET', path: '/api/v1/feature-flags/app' })
      .willRespondWith({ status: 200, headers: { 'Content-Type': 'application/json' }, body: {} })
      .executeTest(async ({ url }) => {
        const client = createApi<paths>({ baseUrl: `${url}/api` })
        await expect(fetchFeatureFlags(client, new AbortController().signal)).resolves.toEqual({})
      })
  })
})
