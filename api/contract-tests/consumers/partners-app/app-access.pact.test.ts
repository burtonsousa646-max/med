import { fileURLToPath } from 'node:url'
import { PactV3 } from '@pact-foundation/pact'
import { describe, expect, it } from 'vitest'
import { fetchFeatureFlags } from '../../../../web/apps/partners-app/host/src/api/feature-flags'
import { fetchUserAccess } from '../../../../web/apps/partners-app/host/src/api/user-access'
import { createApi } from '../../../../web/packages/api-client/src/client'
import type { paths } from '../../../../web/packages/api-client/src/generated/platform'

const directory = fileURLToPath(new URL('../../../pacts/http', import.meta.url))
const content = { 'Content-Type': 'application/json' }

describe('010/T6: контракт чтения доступов кабинета', () => {
  it('R4.1 и R4.4: читает роль, разрешения и флаги', async () => {
    const access = { role: 'partner-employee', permissions: ['stats.access'] }
    const flags = { 'app.section.stats': true }
    const pact = new PactV3({ consumer: 'partners-app', provider: 'api-gateway', dir: directory })
    await pact
      .given('у пользователя подтверждена сессия и есть права кабинета')
      .uponReceiving('чтение доступов кабинета')
      .withRequest({ method: 'GET', path: '/api/v1/partners/access' })
      .willRespondWith({
        status: 200,
        headers: { ...content, 'Cache-Control': 'no-store' },
        body: access,
      })
      .given('флаг статистики включён для пользователя')
      .uponReceiving('чтение флагов кабинета для навигации')
      .withRequest({ method: 'GET', path: '/api/v1/feature-flags/app' })
      .willRespondWith({ status: 200, headers: content, body: flags })
      .executeTest(async ({ url }) => {
        const api = createApi<paths>({ baseUrl: `${url}/api` })
        const { signal } = new AbortController()
        const [receivedAccess, receivedFlags] = await Promise.all([
          fetchUserAccess(api, signal),
          fetchFeatureFlags(api, signal),
        ])
        expect(receivedAccess).toEqual(access)
        expect(receivedFlags).toEqual(flags)
      })
  })
})
