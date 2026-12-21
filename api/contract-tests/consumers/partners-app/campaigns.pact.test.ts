import { fileURLToPath } from 'node:url'
import { PactV3 } from '@pact-foundation/pact'
import { expect, it } from 'vitest'
import { createApi } from '../../../../web/packages/api-client/src/client'
import type { paths } from '../../../../web/packages/api-client/src/generated/platform'

const dir = fileURLToPath(new URL('../../../pacts/http', import.meta.url))
const id = '018f4ca0-f068-7762-8a00-000000004005'
const authorId = '018f4ca0-f068-7762-8a00-000000000002'
const key = '018f4ca0-f068-7762-8a00-000000004006'
const path = '/api/v1/campaign/drafts'
const json = { 'Content-Type': 'application/json' }
const headers = { ...json, 'Idempotency-Key': key }
const denied = { proposal: { title: 'Скидка без прав' } }
const body = { proposal: { title: 'Скидка' } }
const saved = {
  id,
  authorId,
  status: 'draft',
  revision: 1,
  lockedFields: [],
  proposal: body.proposal,
}
const update = { revision: 1, business: {}, proposal: body.proposal }

it('004/T5, T13 — первое изменение, отсутствие входа, прав, карточки и конфликт версии', async () => {
  const pact = new PactV3({ consumer: 'partners-app', provider: 'api-gateway', dir })
  await pact
    .given('партнёр впервые меняет предложение')
    .uponReceiving('создание без реквизитов бизнеса')
    .withRequest({ method: 'POST', path, headers, body })
    .willRespondWith({ status: 201, headers: json, body: saved })
    .given('нет сессии партнёра')
    .uponReceiving('чтение без входа')
    .withRequest({ method: 'GET', path })
    .willRespondWith({ status: 401, headers: json, body: { code: 'unauthenticated' } })
    .given('нет права создания кампании')
    .uponReceiving('создание без права')
    .withRequest({ method: 'POST', path, headers, body: denied })
    .willRespondWith({ status: 403, headers: json, body: { code: 'operation_access_denied' } })
    .given('кампания недоступна партнёру')
    .uponReceiving('чтение чужой кампании')
    .withRequest({ method: 'GET', path: path + '/' + id })
    .willRespondWith({ status: 404, headers: json, body: { code: 'not_found' } })
    .given('версия кампании изменилась')
    .uponReceiving('сохранение старой версии')
    .withRequest({ method: 'PUT', path: path + '/' + id, headers, body: update })
    .willRespondWith({ status: 409, headers: json, body: { code: 'conflict' } })
    .given('отправка комплекта')
    .uponReceiving('отправка комплекта')
    .withRequest({
      method: 'POST',
      path: path + '/' + id + '/submit',
      headers,
      body: { revision: 1 },
    })
    .willRespondWith({ status: 200, headers: json, body: { id, revision: 2, status: 'pending' } })
    .given('согласование менеджером')
    .uponReceiving('согласование менеджером')
    .withRequest({
      method: 'POST',
      path: path + '/' + id + '/approve',
      headers,
      body: { revision: 2 },
    })
    .willRespondWith({ status: 200, headers: json, body: { id, revision: 3, status: 'approved' } })
    .given('возврат на доработку')
    .uponReceiving('возврат на доработку')
    .withRequest({
      method: 'POST',
      path: path + '/' + id + '/reject',
      headers,
      body: { revision: 2, reason: 'Измените условия' },
    })
    .willRespondWith({
      status: 200,
      headers: json,
      body: { id, revision: 3, status: 'changes_required' },
    })
    .given('право согласования отозвано')
    .uponReceiving('право согласования отозвано')
    .withRequest({
      method: 'POST',
      path: path + '/' + id + '/approve',
      headers,
      body: { revision: 5 },
    })
    .willRespondWith({ status: 403, headers: json, body: { code: 'operation_access_denied' } })
    .executeTest(async ({ url }) => {
      const api = createApi<paths>({ baseUrl: url + '/api' })
      const create = (input = body) =>
        api.POST('/v1/campaign/drafts', {
          params: { header: { 'Idempotency-Key': key } },
          body: input,
        })
      expect((await create()).data).toEqual(saved)
      expect((await api.GET('/v1/campaign/drafts')).response.status).toBe(401)
      expect((await create(denied)).response.status).toBe(403)
      const target = { draftId: id }
      expect(
        (await api.GET('/v1/campaign/drafts/{draftId}', { params: { path: target } })).response
          .status,
      ).toBe(404)
      const result = await api.PUT('/v1/campaign/drafts/{draftId}', {
        params: { path: target, header: { 'Idempotency-Key': key } },
        body: update,
      })
      expect(result.response.status).toBe(409)
      expect(result.error?.code).toBe('conflict')
      const params = { path: target, header: { 'Idempotency-Key': key } }
      expect(
        (await api.POST('/v1/campaign/drafts/{draftId}/submit', { params, body: { revision: 1 } }))
          .response.status,
      ).toBe(200)
      expect(
        (await api.POST('/v1/campaign/drafts/{draftId}/approve', { params, body: { revision: 2 } }))
          .response.status,
      ).toBe(200)
      expect(
        (
          await api.POST('/v1/campaign/drafts/{draftId}/reject', {
            params,
            body: { revision: 2, reason: 'Измените условия' },
          })
        ).response.status,
      ).toBe(200)
      expect(
        (await api.POST('/v1/campaign/drafts/{draftId}/approve', { params, body: { revision: 5 } }))
          .response.status,
      ).toBe(403)
    })
})
