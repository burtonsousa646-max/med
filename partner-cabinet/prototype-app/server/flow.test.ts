import { responseJson } from './test-response.ts'
// Сквозная проверка контракта на тестовом сервере: npm test. Годится и для настоящего бэкенда —
// замените call() на fetch к его адресу.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { components, operations } from '../src/api.gen.ts'
type Schemas = components['schemas']
process.env.DB_PATH = ':memory:'
delete process.env.ANTHROPIC_API_KEY // ИИ-поиск в тестах идёт запасным путём, без платных вызовов
const { app } = await import('./index.ts')

let cookie = ''
async function call<T = unknown>(method: string, path: string, body?: object) {
  const res = await app.request(`/api${path}`, { method, headers: { 'content-type': 'application/json', cookie }, body: body && JSON.stringify(body) })
  cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie
  return { status: res.status, body: await responseJson<T>(res) }
}
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

void test('переход: вход, сборка, оплата, запуск, статистика, баланс', async () => {
  assert.equal((await call<Schemas['Catalog']>('GET', '/catalog')).body.offerTypes.length, 5)
  assert.equal((await call<Schemas['Campaign'][]>('GET', '/campaigns')).body.length, 1, 'у новой копии есть черновик')
  await call('POST', '/session/login', { provider: 'sber' })
  const { body: c } = await call<Schemas['Campaign']>('POST', '/campaigns', { type: 'click' })
  assert.equal(c.status, 'draft')
  assert.ok(c.moderation, 'текст по умолчанию со словом «лучший» не проходит проверку')
  const fixed = (await call<Schemas['Campaign']>('PATCH', `/campaigns/${c.id}`, { adText: 'Свежая обжарка у дома', budget: 20000 })).body
  assert.equal(fixed.moderation, null)
  assert.equal(fixed.forecast.amount, 20000)
  const wide = (await call<Schemas['Campaign']>('PATCH', `/campaigns/${c.id}`, { wideCard: true })).body
  assert.equal(wide.wideCard, true)
  assert.equal(Math.round(wide.forecast.cpc * 100), Math.round(fixed.forecast.cpc * 130), 'широкая карточка: клик дороже на 30 %')
  assert.equal((await call<Schemas['Campaign']>('POST', `/campaigns/${c.id}/submit`, {})).status, 400, 'без оферты нельзя')
  assert.equal((await call<Schemas['Campaign']>('POST', `/campaigns/${c.id}/submit`, { acceptOffer: true })).body.status, 'moderation')
  await sleep(4100)
  assert.equal((await call<Schemas['Campaign']>('GET', `/campaigns/${c.id}`)).body.status, 'live')
  await call('PATCH', '/session', { clock: 'd14' })
  const stats = (await call<Schemas['Stats']>('GET', `/campaigns/${c.id}/stats`)).body
  assert.ok(stats.clicks > 0 && stats.daily.length === 14)
  const bal = (await call<Schemas['Balance']>('GET', '/balance')).body
  assert.equal(bal.balance, 20000 + 3000 - stats.spent)
})

void test('купон: сотрудник отправляет, руководитель подтверждает по ссылке, выплаты', async () => {
  await call('POST', '/session/reset')
  await call('POST', '/session/login', { provider: 'gos' })
  await call('PATCH', '/session', { role: 'staff' })
  const { body: c } = await call<Schemas['Campaign']>('POST', '/campaigns', { type: 'coupon' })
  assert.equal(c.forecast.amount, 0, 'купон без предоплаты')
  const sent = (await call<Schemas['Campaign']>('POST', `/campaigns/${c.id}/submit`, {})).body
  assert.equal(sent.status, 'approval')
  const a = (await call<Schemas['Approval']>('POST', `/approvals/${sent.approvalToken}/confirm`, { provider: 'gos' })).body
  assert.equal(a.campaign.status, 'moderation')
  assert.equal(a.needsPay, false)
  await call('PATCH', '/session', { clock: 'd14' })
  const bal = (await call<Schemas['Balance']>('GET', '/balance')).body
  assert.ok(bal.payout)
  assert.ok(bal.payout.due > 0 && bal.payout.fee > 0)
  assert.ok((await call<Schemas['Document'][]>('GET', '/documents')).body.some((d: { id: string }) => d.id === 'agent-11'))
})

void test('ошибки по контракту', async () => {
  assert.equal((await call('GET', '/campaigns/99999')).status, 404)
  assert.equal((await call('POST', '/company/points', { addr: 'ул' })).status, 400)
  const co = (await call<Schemas['Company']>('GET', '/company')).body
  await call('PATCH', `/company/points/${co.points[0].id}`, { active: false })
  assert.equal((await call('PATCH', `/company/points/${co.points[1].id}`, { active: false })).status, 409, 'последнюю точку не выключить')
})

void test('отслеживание: ссылка с click_id, ответ сервера партнёра, спор, CSV', async () => {
  await call('POST', '/session/reset')
  await call('POST', '/session/login', { provider: 'alfa' })
  const { body: c } = await call<Schemas['Campaign']>('POST', '/campaigns', { type: 'lead' })
  assert.match(c.trackingUrl, /utm_source=beeline.*click_id=\{click_id\}/)
  assert.equal((await call<Schemas['Campaign']>('PATCH', `/campaigns/${c.id}`, { landingUrl: 'не адрес' })).status, 400)
  await call<Schemas['Campaign']>('POST', `/campaigns/${c.id}/submit`, { acceptOffer: true })
  const seeded = (await call<Schemas['Conversion'][]>('GET', `/conversions?campaignId=${c.id}`)).body
  assert.equal(seeded.length, 3, 'заявки из формы в приложении')
  assert.ok(seeded.every(x => x.status === 'pending' && x.disputeUntil))

  const { key } = (await call<Schemas['Tracking']>('GET', '/tracking')).body
  const pb = (q: string) => call<Schemas['Conversion']>('GET', `/postback?${q}`)
  assert.equal((await pb(`key=wrong&click_id=bl${c.id}xabcdef`)).status, 401)
  assert.equal((await pb(`key=${key}&click_id=bl99999xabcdef`)).status, 404)
  const lead = (await pb(`key=${key}&click_id=bl${c.id}xabcdef&order_id=A1`)).body
  assert.equal(lead.status, 'pending')
  assert.equal((await pb(`key=${key}&click_id=bl${c.id}xabcdef&order_id=A1`)).body.id, lead.id, 'повтор не создаёт дубль')
  assert.equal((await pb(`key=${key}&click_id=bl${c.id}xabcdef&order_id=A1&status=approved`)).body.status, 'approved')
  assert.equal((await call('PATCH', `/conversions/${lead.id}`, { status: 'rejected' })).status, 409, 'решение уже принято')
  assert.equal((await call<Schemas['Conversion']>('PATCH', `/conversions/${seeded[0].id}`, { status: 'rejected', note: 'дубль' })).body.status, 'rejected')

  const res = await app.request('/api/conversions/import', { method: 'POST', headers: { cookie, 'content-type': 'text/csv' },
    body: `click_id;order_id;status;amount\nbl${c.id}x111111;B1;;\nbl${c.id}x111111;A1;returned;\nbl1x;C1;;\n` })
  const imp = await responseJson<operations['importConversions']['responses'][200]['content']['application/json']>(res)
  assert.deepEqual([imp.created, imp.updated, imp.errors.length], [1, 1, 1])
  assert.equal((await call<Schemas['Tracking']>('GET', '/tracking')).body.connected, true)
  assert.ok((await call<Schemas['Campaign']>('GET', `/campaigns/${c.id}`)).body.partnerEventAt, 'у кампании видно последнее событие от партнёра')
})

void test('витрина: заявка абонента приходит в кабинет партнёра', async () => {
  await call('POST', '/session/reset')
  await call('POST', '/session/login', { provider: 'sber' })
  const { body: c } = await call<Schemas['Campaign']>('POST', '/campaigns', { type: 'lead' })
  assert.equal((await call('POST', `/showcase/${c.id}/act`)).status, 409, 'черновик на витрине не показывается')
  await call<Schemas['Campaign']>('POST', `/campaigns/${c.id}/submit`, { acceptOffer: true })
  await sleep(4100)
  const act = (await call<operations['showcaseAct']['responses'][200]['content']['application/json']>('POST', `/showcase/${c.id}/act`)).body
  assert.ok(act.url.includes(`click_id=${act.clickId}`))
  const conversion = act.conversion
  assert.ok(conversion)
  assert.equal(conversion.source, 'form')
  assert.ok((await call<Schemas['Conversion'][]>('GET', `/conversions?campaignId=${c.id}`)).body.some(x => x.id === conversion.id))
})

void test('ИИ-поиск витрины: без ключа отвечает поиск по словам, проверка запроса и лимит', async () => {
  const offers = [
    { id: 'kolos', partner: 'пекарня «Колос»', title: 'завтрак: круассан и капучино за 199 ₽', small: 'круассан и капучино', cat: 'food', type: 'coupon', dist: 350, price: 199, till: 'ещё 2 дня', bee: true },
    { id: 'pena', partner: 'автомойка «Пена»', title: 'комплексная мойка −25%', small: 'на мойку в будни', cat: 'auto', type: 'promo', dist: 850, till: '30 ноября', bee: false },
  ]
  const context = { district: 'Хамовники', signals: [], viewed: [] }
  const ok = await call<Schemas['AskAnswer']>('POST', '/showcase/ask', { turns: [{ role: 'user', text: 'хочу капучино' }], offers, context })
  assert.equal(ok.status, 200)
  assert.equal(ok.body.source, 'rules')
  assert.deepEqual(ok.body.offerIds, ['kolos'])
  assert.ok(ok.body.questions.length > 0, 'есть кнопки-уточнения')
  const none = (await call<Schemas['AskAnswer']>('POST', '/showcase/ask', { turns: [{ role: 'user', text: 'зоопарк' }], offers, context })).body
  assert.equal(none.offerIds[0], 'kolos', 'ничего не нашёл — показывает ближайшее')
  assert.equal((await call<Schemas['AskAnswer']>('POST', '/showcase/ask', { turns: [{ role: 'assistant', text: 'привет' }], offers, context })).status, 400, 'последний ход — абонента')
  let status = 200
  for (let i = 0; i < 20 && status === 200; i++) status = (await call<Schemas['AskAnswer']>('POST', '/showcase/ask', { turns: [{ role: 'user', text: 'мойка' }], offers, context })).status
  assert.equal(status, 429, 'не больше 20 вопросов за 10 минут')
})
