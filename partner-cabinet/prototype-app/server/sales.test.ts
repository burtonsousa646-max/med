import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, test } from 'node:test'
import { Hono } from 'hono'
import type { MvpSession } from '../shared/mvp-promo.ts'
import { responseJson } from './test-response.ts'

process.env.DB_PATH = ':memory:'
const { db } = await import('./db.ts')
const { accountCookie, createMvp } = await import('./mvp.ts')
const { createV4Staff } = await import('./v4-staff.ts')
after(() => { db.close() })

const adminEmail = 'sales-admin@beeline.ru'
const moderatorEmail = 'sales-moderator@beeline.ru'
const inbox = new Map<string, string>()
function captureCode(email: string, code: string) {
  inbox.set(email, code)
  return Promise.resolve()
}
const api = createMvp(captureCode, email => email === adminEmail ? 'admin' : email === moderatorEmail ? 'staff' : undefined)
const staff = new Hono().route('/api/v4/staff', createV4Staff({
  addresses: [moderatorEmail],
  administrators: [adminEmail],
}, captureCode))
const get = (cookie = '') => ({ headers: { Cookie: cookie } })
const post = (body: object, cookie = '') => ({
  method: 'POST',
  headers: { ...get(cookie).headers, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

async function login(email: string) {
  const challengeResponse = await api.request('/code', post({ email }))
  assert.equal(challengeResponse.status, 200)
  const { challenge } = await responseJson<{ challenge: string }>(challengeResponse)
  const code = inbox.get(email.toLowerCase())
  assert.ok(code)
  const verified = await api.request('/verify', post({ email, challenge, code, role: 'admin' }))
  assert.equal(verified.status, 200)
  const cookie = verified.headers.getSetCookie().find(value => value.startsWith(accountCookie + '='))?.split(';')[0]
  assert.ok(cookie)
  return cookie
}

void test('TC1. Роли продаж зависят от точного домена и полномочий администратора', async () => {
  const managerEmail = 'roles-manager@beeline.ru'
  const otherManagerEmail = 'roles-colleague@beeline.ru'
  const manager = await login('roles-manager@BEELINE.RU')
  await login(otherManagerEmail)
  const admin = await login(adminEmail)
  const moderator = await login(moderatorEmail)
  const role = async (cookie: string) => (await responseJson<MvpSession>(await api.request('/session', get(cookie)))).role
  assert.equal(await role(manager), 'manager')
  assert.equal(await role(admin), 'admin')
  assert.equal(await role(moderator), 'staff')
  for (const email of ['roles-partner@example.test', 'roles-subdomain@sales.beeline.ru', 'roles-suffix@beeline.ru.example.test']) {
    const partner = await login(email)
    assert.equal(await role(partner), undefined, email)
  }

  const team = (cookie: string, body: object) => api.request('/sales/team', post(body, cookie))
  assert.equal((await team(manager, { email: managerEmail, role: 'lead' })).status, 403)
  assert.equal((await team(admin, { email: managerEmail, role: 'lead' })).status, 204)
  assert.equal(await role(manager), 'lead')
  assert.equal((await team(manager, { email: otherManagerEmail, branch: 'Несуществующий регион' })).status, 422)
  assert.equal((await team(manager, { email: otherManagerEmail, branch: 'Москва' })).status, 204)
  assert.equal(db.prepare('select branch from sales_members where email=?').get(otherManagerEmail)?.branch, 'Москва')
  assert.equal((await team(manager, { email: otherManagerEmail, role: 'lead' })).status, 403)
  assert.equal((await team(manager, { email: managerEmail, role: 'manager' })).status, 403)
  assert.equal((await staff.request('/api/v4/staff/submissions/search', post({}, manager))).status, 401)
  assert.equal((await staff.request('/api/v4/staff/team', get(manager))).status, 401)
  assert.equal((await staff.request('/api/v4/staff/submissions/' + randomUUID() + '/review',
    post({ reviewed: true, paid: true, erid: 'ExampleErid', version: 0 }, manager))).status, 401)
  assert.equal((await team(admin, { email: managerEmail, role: 'manager' })).status, 204)
  assert.equal(await role(manager), 'manager')
  assert.equal((await team(manager, { email: otherManagerEmail, branch: 'Санкт-Петербург' })).status, 403)
  assert.equal((await staff.request('/api/v4/staff/submissions/search', post({}, manager))).status, 401)
})
