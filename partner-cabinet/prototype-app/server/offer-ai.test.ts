import { responseJson } from './test-response.ts'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { emptyOffer } from '../shared/campaign-offer.ts'
import type { OfferAiInput, OfferAiResponse } from '../shared/offer-ai.ts'
import { createOfferAi, offerAnswer } from './offer-ai.ts'

type ReplayResponse = Extract<OfferAiResponse, { answer: unknown }>

const base = {
  mode: 'manual', name: 'Автоплюс', category: 'Шиномонтаж',
  offer: { ...emptyOffer, title: 'Скидка 20% на замену резины', discount: '20', promo: 'TEST_20' },
  request: 'Сделай скидку 25%', hasImage: false, hasLogo: false,
} satisfies OfferAiInput
const replayFile = fileURLToPath(new URL('../scripts/fixtures/offer-ai-codex.json', import.meta.url))
const replay = createOfferAi({ provider: 'codex-replay', replayFile })
const call = (app: ReturnType<typeof createOfferAi>, input: OfferAiInput) => app.request('/offer-ai', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
})
const answer = {
  status: 'draft', patch: { discount: '25', title: 'Скидка 25% на замену резины' }, options: [], question: null,
  visual: { action: 'keep', assetId: null, prompt: null }, logoAssetId: null,
}

void test('a capped discount cannot become a fixed discount in the model response', () => {
  const input = { ...base, offer: { ...emptyOffer, title: 'На замену резины' }, request: 'Скидка до 25% на замену резины' }
  assert.equal(offerAnswer(answer, input), null)
  assert.ok(offerAnswer({ ...answer, patch: { title: 'Скидка до 25% на замену резины' } }, input))
})

void test('Codex replay uses the same validation for first draft, ideas, revision and clarification', async () => {
  const auto = { ...base, mode: 'auto', request: '', offer: { ...emptyOffer, title: 'Шиномонтаж' } } as const
  const result = await responseJson<ReplayResponse>(await call(replay, auto))
  assert.equal(result.source, 'codex-replay')
  assert.deepEqual(result.answer.patch, { title: 'Сезонная замена шин' })
  const ideas = await responseJson<ReplayResponse>(await call(replay, { ...auto, category: 'Кофейня', offer: { ...emptyOffer, title: 'Меню кофейни' } }))
  assert.equal(ideas.answer.status, 'ideas')
  assert.equal(ideas.answer.options.length, 3)
  assert.deepEqual(ideas.answer.patch, {})
  const manual = await responseJson<ReplayResponse>(await call(replay, base))
  assert.deepEqual(manual.answer.patch, answer.patch)
  const clarify = await responseJson<ReplayResponse>(await call(replay, {
    ...base, request: 'Добавь подарок', offer: { ...emptyOffer, title: 'Сезонная замена шин' },
  }))
  assert.equal(clarify.answer.status, 'needs_input')
  assert.deepEqual(clarify.answer.patch, {})
})

void test('validator rejects unrequested discounts, rewritten promo codes and modifications to auto locks', () => {
  assert.equal(offerAnswer({ ...answer, patch: { discount: '40' } }, base), null)
  assert.equal(offerAnswer({ ...answer, patch: { promo: 'TEST_25' } }, base), null)
  assert.equal(offerAnswer({ ...answer, patch: { title: 'Лучшая скидка' } }, { ...base, mode: 'auto', lockedFields: ['title'] }), null)
  assert.equal(offerAnswer(answer, { ...base, mode: 'auto' }), null)
  assert.equal(offerAnswer({ ...answer, status: 'needs_input', question: 'Уточните услугу' }, base), null)
  assert.equal(offerAnswer({ ...answer, patch: { promo: 'Demo_25' } }, { ...base, request: 'Промокод Demo_25' })?.patch.promo, 'Demo_25')
})

void test('BeePartners chat sends the rules, schema and relevant offer facts, then validates the reply', async () => {
  let called = 0
  const api = createOfferAi({ provider: 'beepartners', key: 'test-only', send: async (path, payload, key, signal) => {
    called++
    assert.equal(path, 'chat/completions')
    assert.equal(key, 'test-only')
    assert.ok(signal instanceof AbortSignal)
    const body = payload as {model: string; messages: {role: string; content: string}[]}
    assert.equal(body.model, 'glm-5.3-flash')
    assert.deepEqual(body.messages.map(message => message.role), ['system', 'user'])
    assert.ok(body.messages[0].content.includes('## Как удалить фон'))
    assert.ok(body.messages[0].content.includes('"additionalProperties":false'))
    const context = JSON.parse(body.messages[1].content) as {
      hasPromo: boolean
      offer: { promo?: unknown }
      inn?: unknown
      request: string
    }
    assert.equal(context.hasPromo, true)
    assert.equal(context.offer.promo, undefined)
    assert.equal(context.inn, undefined)
    assert.equal(context.request, base.request)
    return Promise.resolve(Response.json({choices: [{finish_reason:'stop', message:{content:JSON.stringify(answer)}}]}))
  } })
  const result = await call(api, base)
  assert.equal(result.status, 200)
  assert.deepEqual(await result.json(), {source:'api', answer})
  assert.equal(called, 1)
})

void test('BeePartners reports rate limits and rejects incomplete, invalid or invented conditions', async () => {
  for (const [upstream, status] of [
    [new Response(null, {status: 429}), 429],
    [new Response(null, {status: 403}), 502],
    [Response.json({choices:[{message:{content:'ошибка'}}]}), 502],
    [Response.json({choices:[{finish_reason:'length', message:{content:JSON.stringify(answer)}}]}), 502],
    [Response.json({choices:[{message:{content:JSON.stringify({...answer,patch:{discount:'50'}})}}]}), 502],
  ] as const) {
    const app = createOfferAi({provider:'beepartners', key:'test-only', send: () => Promise.resolve(upstream)})
    assert.equal((await call(app, base)).status, status)
  }
})

void test('no configuration stays local and production cannot enable replay', async () => {
  assert.deepEqual(await (await call(createOfferAi({}), base)).json(), { source: 'disabled' })
  assert.equal((await call(createOfferAi({ provider: 'codex-replay', replayFile, production: true }), base)).status, 503)
  assert.equal((await call(createOfferAi({ provider: 'beepartners' }), base)).status, 503)
})
