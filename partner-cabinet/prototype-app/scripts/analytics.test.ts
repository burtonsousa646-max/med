import assert from 'node:assert/strict'
import { test } from 'node:test'
import { acquisitionTags, allowPublicClick, analytics, createFunnelTracker, safeParams, type EventParams } from '../src/analytics.ts'

void test('analytics accepts only fixed categories and bounded metrics, never form data', () => {
  const input = {
    step: 'offer', source: 'hero', has_image: true, duration_ms: Infinity,
    phone: '+79000000001', inn: '1234567894', address: 'Покровка, 12', prompt: 'Мой текст',
    field: 'Мой текст', reason: 'Покровка, 12', toString: 'not-a-function', choice: 1234567894,
  } as unknown as EventParams
  assert.deepEqual(safeParams(input), { product: 'campaign_v4', schema: 1, step: 'offer', source: 'hero', has_image: true, choice: 2 })
  assert.deepEqual(safeParams({ duration_ms: 250.6, address_count: -1, error_count: 999 }), {
    product: 'campaign_v4', schema: 1, duration_ms: 251, address_count: 0, error_count: 100,
  })
})

void test('acquisition URLs preserve allowed campaign tags and discard arbitrary query values', () => {
  const tags = acquisitionTags('?utm_source=yandex&utm_medium=cpc&utm_campaign=кофе&yclid=12345&phone=79000000001&token=secret&utm_term=user@example.com')
  const query = new URLSearchParams(tags)
  assert.equal(query.get('utm_source'), 'yandex')
  assert.equal(query.get('utm_campaign'), 'кофе')
  assert.equal(query.get('yclid'), '12345')
  assert.equal(query.has('phone'), false)
  assert.equal(query.has('token'), false)
  assert.equal(query.has('utm_term'), false)
})

void test('SPA views deduplicate StrictMode and rerenders but count genuine returns', () => {
  const calls: unknown[][] = []
  let clock = 0
  const tracker = createFunnelTracker((...args) => calls.push(args), () => clock)
  tracker.event('v4_draft_restore', { result: 'empty' })
  assert.equal(calls.length, 0, 'Events wait for a first valid page hit')
  assert.equal(tracker.view('/v4/create/business'), true)
  assert.equal(tracker.view('/v4/create/business'), false)
  assert.deepEqual(calls.map(c => c[1]), ['/v4/create/business', 'v4_business_view', 'v4_draft_restore'])
  clock = 12500
  tracker.view('/v4/create/details')
  const leave = calls.find(c => c[1] === 'v4_step_leave')!
  assert.equal((leave[2] as Record<string, unknown>).duration_ms, 12500)
  tracker.view('/v4/create/business')
  assert.equal(calls.filter(c => c[1] === 'v4_business_view').length, 2)
  tracker.view(null)
  assert.equal(tracker.view('/v4/create/business'), true)
})

void test('a banner click on direct cabinet entry is sent immediately and only once', () => {
  const calls: unknown[][] = []
  const tracker = createFunnelTracker((...args) => calls.push(args))
  const goal = 'mvp_ai_assistants_click'
  tracker.event(goal, { placement: 'partner_cabinet_sidebar' })
  assert.deepEqual(calls, [
    ['reachGoal', goal, { product: 'campaign_mvp', schema: 1, placement: 'partner_cabinet_sidebar' }],
  ])
  tracker.view('/app/campaigns')
  assert.equal(calls.filter(call => call[1] === goal).length, 1)
})

void test('success views and reloads never generate completion conversions', () => {
  const calls: unknown[][] = []
  for (let reload = 0; reload < 2; reload++) {
    const tracker = createFunnelTracker((...args) => calls.push(args))
    tracker.view('/v4/create/success')
    tracker.view('/v4/create/success')
  }
  assert.equal(calls.filter(c => c[1] === 'v4_success_view').length, 2)
  assert.equal(calls.filter(c => c[1] === 'v4_setup_complete').length, 0)
})

void test('blocked or unavailable analytics cannot break the product', () => {
  const tracker = createFunnelTracker(() => { throw new Error('Blocked') })
  assert.doesNotThrow(() => {
    tracker.view('/v4')
    tracker.event('v4_cta_click', { source: 'hero' })
    tracker.view('/v4/create/business')
    analytics.view('/v4') // No configured counter in Node: no browser globals required.
  })
})

void test('MVP conversion requires an action, receipt views are canonical and never contain the application ID', () => {
  const calls: unknown[][] = []
  const tracker = createFunnelTracker((...args) => calls.push(args))
  tracker.view('/')
  tracker.event('mvp_start_click')
  tracker.view('/app/')
  tracker.event('mvp_code_sent')
  tracker.event('mvp_email_verified')
  tracker.view('/app/campaigns/new')
  tracker.event('mvp_requisites_view')
  tracker.event('mvp_company_confirmed')
  tracker.event('mvp_contract_ready')
  tracker.event('mvp_submit_attempt')
  tracker.event('mvp_submit_error')
  assert.equal(calls.some(c => c[1] === 'mvp_campaign_submitted'), false)
  tracker.event('mvp_submit_attempt')
  tracker.event('mvp_campaign_submitted', { online:true, address_count:0 })
  tracker.view('/app/campaigns/detail')
  tracker.view('/app/campaigns/detail')
  tracker.view(null)
  tracker.view('/app/campaigns/detail')
  assert.equal(calls.filter(c => c[1] === 'mvp_campaign_submitted').length, 1)
  assert.equal(calls.filter(c => c[1] === '/app/campaigns/detail').length, 2)
  assert.ok(calls.filter(c=>c[0]==='reachGoal').every(c => (c[2] as {product:string}).product==='campaign_mvp'))
})

void test('Витрина учитывает вход один раз, различает каталог и карточку и учитывает новый визит', () => {
  const calls: unknown[][] = []
  const tracker = createFunnelTracker((...args) => calls.push(args))
  tracker.view('/market/')
  tracker.view('/market/')
  tracker.view('/market/offer')
  tracker.view('/market/offer')
  tracker.event('market_offer_open', { surface: 'search', has_promo: true })
  tracker.view('/market/')
  tracker.view(null)
  tracker.view('/market/offer')
  assert.deepEqual(calls.map(c => c[1]), [
    '/market/', 'market_view', '/market/offer', 'market_offer_open', '/market/', '/market/offer', 'market_view',
  ])
  assert.deepEqual(calls[3]?.[2], { product: 'market', schema: 1, surface: 'search', has_promo: true })
})

void test('Цели витрины не передают произвольный текст, координаты, коды и ссылки', () => {
  const data = {
    surface: 'пользовательский запрос', filter: 'city', destination: 'https://example.test/secret',
    promo: 'CODE', query: 'example', lat: 54, city: 'Москва', offerId: 'private-id', action: 'add',
  } as unknown as EventParams
  assert.deepEqual(safeParams(data), { product: 'campaign_v4', schema: 1, filter: 'city', action: 'add' })
})

void test('Общий счётчик по умолчанию работает только в production и поддерживает отключение', async () => {
  const { funnelCounterId } = await import('../shared/funnel-counter.ts')
  assert.equal(funnelCounterId({ MODE: 'production' }), 115140394)
  assert.equal(funnelCounterId({ MODE: 'development' }), 0)
  assert.equal(funnelCounterId({ MODE: 'partner-demo', VITE_METRIKA_ID: '115140394' }), 0)
  for (const id of ['0', '-1', '1.2', 'invalid']) {
    assert.equal(funnelCounterId({ MODE: 'production', VITE_METRIKA_ID: id }), 0)
  }
})

void test('Карта кликов пропускает только публичные адреса с известными параметрами', () => {
  const allows = (path: string) => allowPublicClick(new URL(path, 'https://example.test'))
  for (const path of ['/', '/v6/', '/v6?utm_source=fixture#showcase', '/market', '/market/?utm_source=test', '/market?view=search', '/market/offer/abc-123']) assert.ok(allows(path))
  for (const path of ['/app/', '/app/staff', '/?view=search', '/v6#private', '/v6?email=private', '/marketing', '/market?q=private', '/market?view=other', '/market/?utm_source=a&utm_source=secret',
    '/market/offer/abc#private', '/market?utm_source=abc@example.test']) assert.ok(!allows(path))
})
