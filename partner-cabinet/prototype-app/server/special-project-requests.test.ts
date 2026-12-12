import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import nodemailer, { type SendMailOptions } from 'nodemailer'
import { contractMailbox } from '../shared/partner-campaign-draft.ts'

process.env.DB_PATH = ':memory:'
process.env.PARTNERS_ONLY = 'true'
const { app } = await import('./index.ts')
const { db } = await import('./db.ts')
const { deliverSpecialProjectMail } = await import('./special-project-requests.ts')

const endpoint = '/api/v6/special-project-requests'
const request = { requestId: randomUUID(), company: 'Цветочная', email: 'partner@example.test', brief: 'Открываем магазин', consent: true }
const post = (body: unknown) => app.request(endpoint, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

beforeEach(() => { db.exec('delete from v6_special_project_requests') })

void test('публичная форма проверяет поля, сохраняет согласие и обрабатывает повторы', async () => {
  const malformed = await app.request(endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{',
  })
  assert.equal(malformed.status, 400)
  for (const patch of [
    { requestId: 'draft' }, { company: ' ' }, { company: 'я'.repeat(161) },
    { email: 'wrong' }, { email: 'one@example.test,two@example.test' },
    { brief: 'я'.repeat(2001) }, { brief: null }, { consent: false },
  ]) assert.equal((await post({ ...request, ...patch })).status, 400, JSON.stringify(patch).slice(0, 80))
  assert.equal((await post({ ...request, brief: 'я'.repeat(9000) })).status, 413)

  const [first, repeat] = await Promise.all([post(request), post(request)])
  assert.deepEqual([first.status, repeat.status].sort(), [200, 201])
  for (const response of [first, repeat]) {
    assert.deepEqual(await response.json(), { id: request.requestId, status: 'accepted' })
    assert.equal(response.headers.get('set-cookie'), null)
  }
  assert.equal((await post({ ...request, company: 'Другая' })).status, 409)
  const rows = db.prepare('select company, email, brief, consent_at from v6_special_project_requests').all()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].company, request.company)
  assert.equal(rows[0].email, request.email)
  assert.equal(rows[0].brief, request.brief)
  assert.ok(Number(rows[0].consent_at) > 0)
})

void test('очередь переживает сбой SMTP и сохраняет один идентификатор письма при повторе', async () => {
  assert.equal((await post(request)).status, 201)
  const from = 'notices@example.test'
  const now = Date.now()
  let messageId: string | undefined
  assert.equal(await deliverSpecialProjectMail(from, async message => {
    messageId = message.messageId
    return Promise.reject(new Error('SMTP offline'))
  }, now), false)
  assert.ok(messageId)
  assert.equal(await deliverSpecialProjectMail(from, () => Promise.reject(new assert.AssertionError({ message: 'Ранняя отправка' })), now + 59_999), false)

  const transport = nodemailer.createTransport({ jsonTransport: true })
  const send = async (message: SendMailOptions) => {
    assert.equal(message.messageId, messageId)
    assert.equal(message.to, contractMailbox)
    assert.deepEqual(message.replyTo, { name: '', address: request.email })
    assert.ok(typeof message.text === 'string' && message.text.includes(request.brief))
    await transport.sendMail(message)
  }
  const results = await Promise.all([
    deliverSpecialProjectMail(from, send, now + 60_000),
    deliverSpecialProjectMail(from, send, now + 60_000),
  ])
  assert.deepEqual(results.sort(), [false, true])
  assert.equal(await deliverSpecialProjectMail(from, () => Promise.reject(new assert.AssertionError({ message: 'Повторная отправка' })), now + 60_001), false)
})

void test('общий лимит ограничивает новые заявки и пропускает повторы', async () => {
  assert.equal((await post(request)).status, 201)
  for (let index = 0; index < 29; index++) {
    assert.equal((await post({ ...request, requestId: randomUUID(), brief: undefined })).status, 201)
  }
  const newRequest = { ...request, requestId: randomUUID() }
  const limited = await post(newRequest)
  assert.equal(limited.status, 429)
  assert.ok(Number(limited.headers.get('Retry-After')) > 0)
  assert.equal((await post(request)).status, 200)
  db.prepare('update v6_special_project_requests set consent_at = ? where id = ?').run(Date.now() - 600_001, request.requestId)
  assert.equal((await post(newRequest)).status, 201)
})
