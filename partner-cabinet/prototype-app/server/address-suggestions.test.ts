import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createAutocomplete } from './autocomplete.ts'
import { addressError, promoDay, targetingErrors, validPromo } from '../shared/mvp-promo.ts'

const ask = (app: ReturnType<typeof createAutocomplete>, query: unknown) =>
  app.request('/api/autocomplete/address', {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({query}),
  })

void test('Подсказки передают только адрес и количество вариантов, пропускают дубли и слишком длинные строки', async () => {
  const request: typeof fetch = async (url, init) => {
    assert.equal(url, 'https://suggestions.dadata.ru/suggestions/api/4_1/rs/suggest/address')
    const body = init?.body
    assert.ok(typeof body === 'string')
    assert.deepEqual(JSON.parse(body), {query: 'г Самара, Сад', count: 6})
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Token test-token')
    return Promise.resolve(Response.json({suggestions: [
      {value: ' г Самара,  ул Садовая ', data: {house: null}},
      {value: 'Г САМАРА, УЛ САДОВАЯ'}, null, {value: 'я'.repeat(201)}, {value: 42},
      {value: 'г Самара, ул Садовая, д 18'}, {value: 'лишний вариант'},
    ]}))
  }
  const response = await ask(createAutocomplete({token: () => 'test-token', request}), ' г Самара, Сад ')
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  assert.deepEqual(await response.json(), {addresses: ['г Самара, ул Садовая','г Самара, ул Садовая, д 18']})
})

void test('Поиск не отправляет ошибочные запросы и работает без доступа к справочнику', async () => {
  let calls = 0
  const app = createAutocomplete({token: () => undefined, request: async () => { calls++; return Promise.reject(Error()) }})
  for (const bad of [null, 123, '  ', 'са', 'Сам\nара', 'я'.repeat(201)]) assert.equal((await ask(app, bad)).status, 400)
  assert.equal((await ask(app, 'я'.repeat(600))).status, 413)
  assert.equal((await ask(app, 'Самара')).status, 503)
  assert.equal(calls, 0)
})

void test('Нет совпадений, ошибка провайдера и лимит подсказок различаются', async () => {
  const app = (request: typeof fetch) => createAutocomplete({token: () => 'test-token', request})
  const suggest = (request: typeof fetch) => ask(app(request), 'Самара')
  assert.deepEqual(await (await suggest(async () => Promise.resolve(Response.json({suggestions: []})))).json(), {addresses: []})
  assert.equal((await suggest(async () => Promise.resolve(Response.json({})))).status, 502)
  assert.equal((await suggest(async () => { return Promise.reject(Error()) })).status, 502)
  assert.equal((await suggest(async () => Promise.resolve(new Response(null, {status: 429})))).status, 429)
})

void test('Нельзя отправить кампанию с ошибочным адресом, даже если его ввели вручную', () => {
  const offer = {code:'CAFE90', off:'90', cond:'Кофе', site:'', till:promoDay(1), design:'plain',
    online:false, mode:'auto', area:'рядом с точкой'}
  for (const address of ['12345', '!!!??', 'Самара', 'г Самара, ул Садовая', 'я'.repeat(201)]) {
    assert.ok(addressError([address], 0), address)
    assert.equal(validPromo({...offer, addresses:[address]}), false, address)
  }
  for (const address of ['г Самара, ул Садовая, д 18', 'Покровка, 12', 'Самара, ТЦ «Космопорт»', 'село Мирное, б/н']) {
    assert.equal(addressError([address], 0), '', address)
    assert.equal(validPromo({...offer, addresses:[address]}), true, address)
    assert.ok(addressError([address, ' '+address.toUpperCase()+' '], 1))
  }
  assert.equal(targetingErrors({addresses:['12345'], online:true}).addresses, '')
})
