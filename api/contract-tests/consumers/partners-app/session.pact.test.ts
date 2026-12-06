import { PactV3 } from '@pact-foundation/pact'
import { createContractSession } from '../../../../web/apps/partners-app/host/test/contractSession'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const directory = fileURLToPath(new URL('../../../pacts/http', import.meta.url))
const profile = { userId: '018f4ca0-f068-7762-8a00-000000000002', canInvite: false }

describe('Контракт сессии кабинета с Gateway', () => {
  it('R2.2 получает подтверждённый профиль', async () => {
    const pact = new PactV3({ consumer: 'partners-app', provider: 'api-gateway', dir: directory })
    await pact
      .given('сессия активна')
      .uponReceiving('запрос профиля партнёра')
      .withRequest({ method: 'GET', path: '/api/v1/partners/profile' })
      .willRespondWith({
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        body: profile,
      })
      .executeTest(async ({ url }) => {
        const { session, appStore } = createContractSession(url)
        await session.checkSession()
        expect(appStore.get().user?.userId).toBe(profile.userId)
      })
  })

  it('R3.4 обновляет истёкший access token', async () => {
    const pact = new PactV3({ consumer: 'partners-app', provider: 'api-gateway', dir: directory })
    await pact
      .given('refresh cookie действительна')
      .uponReceiving('обновление сессии кабинета')
      .withRequest({ method: 'POST', path: '/api/v1/auth/sessions/refresh' })
      .willRespondWith({ status: 204 })
      .executeTest(async ({ url }) => {
        let calls = 0
        const fetcher: typeof fetch = async (input, init) => {
          if ((input as Request).url.endsWith('/v1/partners/profile')) {
            calls += 1
            return calls === 1
              ? Response.json({ code: 'access_expired', message: 'Доступ истёк' }, { status: 401 })
              : Response.json(profile)
          }
          return fetch(input, init)
        }
        const { session, store } = createContractSession(url, fetcher)
        await session.checkSession()
        expect(store.get().status).toBe('authenticated')
        expect(calls).toBe(2)
      })
  })
})
