import { fileURLToPath } from 'node:url'
import { PactV3 } from '@pact-foundation/pact'
import { expect, it } from 'vitest'
import { createApi } from '../../../../web/packages/api-client/src/client'
import type { paths } from '../../../../web/packages/api-client/src/generated/platform'

const dir = fileURLToPath(new URL('../../../pacts/http', import.meta.url))
const org = '/v1/partners/sales-points'
const campaign = '/v1/campaign/sales-points'
const id = '018f4ca0-f068-7762-8a00-000000001061'
const text = { name: 'Центр', address: 'Москва' }
const point = { id, ...text, revision: 1, isActive: true }
const change = { ...text, revision: 1, isActive: false }
const createHeader = { 'Idempotency-Key': '018f4ca0-f068-7762-8a00-000000001062' }
const updateHeader = { 'Idempotency-Key': '018f4ca0-f068-7762-8a00-000000001063' }
const conflictHeader = { 'Idempotency-Key': '018f4ca0-f068-7762-8a00-000000001064' }
const json = { 'Content-Type': 'application/json' }

/** После отключения клиент сохраняет новую версию, а при конфликте должен перечитать карточку. */
it('006/T13 — справочник, выбор в кампании, создание и отключение точки', async () => {
  const pact = new PactV3({ consumer: 'partners-app', provider: 'api-gateway', dir })
  await pact
    .given('сотрудник читает справочник')
    .uponReceiving('страница справочника точек')
    .withRequest({ method: 'GET', path: '/api' + org, query: { limit: '1', cursor: 'before' } })
    .willRespondWith({ status: 200, headers: json, body: { items: [point], nextCursor: 'next' } })
    .given('сотрудник редактирует кампанию')
    .uponReceiving('выбор точки для кампании')
    .withRequest({ method: 'GET', path: '/api' + campaign })
    .willRespondWith({ status: 200, headers: json, body: { items: [{ id, ...text }] } })
    .given('менеджер управляет точками')
    .uponReceiving('создание активной точки')
    .withRequest({
      method: 'POST',
      path: '/api' + org,
      headers: { ...json, ...createHeader },
      body: text,
    })
    .willRespondWith({ status: 201, headers: json, body: point })
    .given('менеджер управляет точками')
    .uponReceiving('отключение точки с проверкой версии')
    .withRequest({
      method: 'PUT',
      path: '/api' + org + '/' + id,
      headers: { ...json, ...updateHeader },
      body: change,
    })
    .willRespondWith({ status: 200, headers: json, body: { id, ...change, revision: 2 } })
    .given('коллега изменил точку')
    .uponReceiving('обновление устаревшей версии точки')
    .withRequest({
      method: 'PUT',
      path: '/api' + org + '/' + id,
      headers: { ...json, ...conflictHeader },
      body: change,
    })
    .willRespondWith({ status: 409, headers: json, body: { code: 'conflict' } })
    .executeTest(async ({ url }) => {
      const client = createApi<paths>({ baseUrl: url + '/api' })
      const page = await client.GET(org, { params: { query: { limit: 1, cursor: 'before' } } })
      expect(page.data).toEqual({ items: [point], nextCursor: 'next' })
      expect((await client.GET(campaign)).data).toEqual({ items: [{ id, ...text }] })
      const created = await client.POST(org, { params: { header: createHeader }, body: text })
      expect(created.data).toEqual(point)
      const updated = await client.PUT('/v1/partners/sales-points/{salesPointId}', {
        params: { path: { salesPointId: id }, header: updateHeader },
        body: change,
      })
      expect(updated.data).toEqual({ id, ...change, revision: 2 })
      const conflict = await client.PUT('/v1/partners/sales-points/{salesPointId}', {
        params: { path: { salesPointId: id }, header: conflictHeader },
        body: change,
      })
      expect(conflict.response.status).toBe(409)
      expect(conflict.error?.code).toBe('conflict')
    })
})
