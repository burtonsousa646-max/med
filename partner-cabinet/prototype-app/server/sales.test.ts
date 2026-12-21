import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, test } from 'node:test'
import { Hono } from 'hono'
import type { MvpSession, Promo } from '../shared/mvp-promo.ts'
import { emptyCampaignDraft } from '../shared/campaign-draft.ts'
import type { CatalogListItem } from '../shared/market-catalog.ts'
import type { BoardCard, DashboardList, DashboardOverview } from '../shared/cabinet-dashboard.ts'
import type { SalesBranchOverview, SalesCampaignDetails, SalesMember, SalesReport, SalesView } from '../shared/sales.ts'
import { responseJson } from './test-response.ts'

process.env.DB_PATH = ':memory:'
const { db } = await import('./db.ts')
const { accountCookie, createMvp } = await import('./mvp.ts')
const { createV4Staff } = await import('./v4-staff.ts')
const { moveCampaign, readReview, updateReview } = await import('./market.ts')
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

async function login(email: string, source = '') {
  const challengeResponse = await api.request('/code', post({ email }))
  assert.equal(challengeResponse.status, 200)
  const { challenge } = await responseJson<{ challenge: string }>(challengeResponse)
  const code = inbox.get(email.toLowerCase())
  assert.ok(code)
  const verified = await api.request('/verify', post({ email, challenge, code, role: 'admin' }, source))
  assert.equal(verified.status, 200)
  const cookie = verified.headers.getSetCookie().find(value => value.startsWith(accountCookie + '='))?.split(';')[0]
  assert.ok(cookie)
  return cookie
}

type ReportFilter = {
  view?: SalesView
  manager?: string
  branch?: string
  q?: string
  page?: number
  client?: string
  stage?: 'signed' | 'sales' | 'paid'
}

async function report(cookie: string, filter: ReportFilter = {}) {
  const response = await api.request('/sales', post(filter, cookie))
  assert.equal(response.status, 200, await response.clone().text())
  return responseJson<SalesReport>(response)
}

async function referralVisit(code: string | null) {
  assert.ok(code)
  assert.match(code, /^[A-Za-z0-9_-]{24}$/)
  const response = await api.request('/referral', post({ code }))
  assert.equal(response.status, 204)
  const cookie = response.headers.getSetCookie()[0]?.split(';')[0]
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
  assert.equal((await api.request('/sales', post({}))).status, 401)
  assert.equal((await api.request('/sales', post({}, moderator))).status, 403)

  const listTeam = (cookie?: string) => api.request('/sales/team', get(cookie))
  const readTeam = async (cookie: string) => {
    const response = await listTeam(cookie)
    assert.equal(response.status, 200, await response.clone().text())
    return responseJson<SalesMember[]>(response)
  }
  assert.equal((await listTeam()).status, 401)
  assert.equal((await listTeam(manager)).status, 403)
  assert.equal((await listTeam(moderator)).status, 403)

  for (const email of ['roles-partner@example.test', 'roles-subdomain@sales.beeline.ru', 'roles-suffix@beeline.ru.example.test']) {
    const partner = await login(email)
    assert.equal(await role(partner), undefined, email)
    assert.equal((await api.request('/sales', post({}, partner))).status, 403, email)
    assert.equal((await listTeam(partner)).status, 403, email)
  }

  const otherMember: SalesMember = { email: otherManagerEmail, branch: '', role: 'manager' }
  const promotedMember: SalesMember = { email: managerEmail, branch: '', role: 'manager' }
  const colleagues = [otherMember, promotedMember]
  assert.deepEqual(await readTeam(admin), colleagues)

  const team = (cookie: string, body: object) => api.request('/sales/team', post(body, cookie))
  assert.equal((await team(manager, { email: managerEmail, role: 'lead' })).status, 403)
  assert.equal((await team(admin, { email: managerEmail, role: 'lead' })).status, 204)
  assert.equal(await role(manager), 'lead')
  promotedMember.role = 'lead'
  assert.deepEqual(await readTeam(manager), colleagues)
  assert.equal((await report(manager)).role, 'lead')
  assert.equal((await team(manager, { email: otherManagerEmail, branch: 'Несуществующий регион' })).status, 422)
  assert.equal((await team(manager, { email: otherManagerEmail, branch: 'Москва' })).status, 204)
  otherMember.branch = 'Москва'
  assert.deepEqual(await readTeam(manager), colleagues)
  assert.deepEqual(await readTeam(admin), colleagues)
  assert.equal((await report(admin)).team.find(member => member.email === otherManagerEmail)?.branch, 'Москва')
  assert.equal((await team(manager, { email: otherManagerEmail, role: 'lead' })).status, 403)
  assert.equal((await team(manager, { email: managerEmail, role: 'manager' })).status, 403)
  assert.equal((await staff.request('/api/v4/staff/submissions/search', post({}, manager))).status, 401)
  assert.equal((await staff.request('/api/v4/staff/team', get(manager))).status, 401)
  assert.equal((await staff.request('/api/v4/staff/submissions/' + randomUUID() + '/review',
    post({ reviewed: true, paid: true, erid: 'ExampleErid', version: 0 }, manager))).status, 401)
  assert.equal((await team(admin, { email: managerEmail, role: 'manager' })).status, 204)
  assert.equal(await role(manager), 'manager')
  assert.equal((await listTeam(manager)).status, 403)
  promotedMember.role = 'manager'
  assert.deepEqual(await readTeam(admin), colleagues)
  assert.equal((await report(manager)).role, 'manager')
  assert.equal((await team(manager, { email: otherManagerEmail, branch: 'Санкт-Петербург' })).status, 403)
  assert.equal((await staff.request('/api/v4/staff/submissions/search', post({}, manager))).status, 401)
})

void test('TC2. Источник регистрации и закрепление по ИНН сохраняются при повторном входе', async t => {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const firstEmail = 'client-first@beeline.ru'
  const secondEmail = 'client-second@beeline.ru'
  const leadEmail = 'client-lead@beeline.ru'
  const partnerEmail = 'referred-client@example.test'
  const first = await login(firstEmail)
  const second = await login(secondEmail)
  const lead = await login(leadEmail)
  const adminCookie = await loginAfterCooldown(adminEmail)
  assert.equal((await api.request('/sales/team', post({ email: leadEmail, role: 'lead' }, adminCookie))).status, 204)
  for (const [email, branch] of [[firstEmail, 'Москва'], [secondEmail, 'Санкт-Петербург']]) {
    assert.equal((await api.request('/sales/team', post({ email, branch }, adminCookie))).status, 204)
  }

  const a = await report(first), b = await report(second)
  assert.notEqual(a.referral, b.referral)
  const sourceA = await referralVisit(a.referral)
  const partnerCookie = await login(partnerEmail, sourceA)
  const emailFunnel = await report(first, { client: partnerEmail.toUpperCase() })
  assert.equal(emailFunnel.items[0]?.email, partnerEmail)
  assert.deepEqual(emailFunnel.totals, {
    visits: 1, registrations: 1, clients: 1, campaigns: 0, signed: 0, sales: 0, paid: 0, unpaid: 0,
  })
  const company = { inn: '7707083893', company: 'Фонарики', addr: '' }
  assert.equal((await api.request('/company', post(company, partnerCookie))).status, 200)
  const referred = await report(first)
  assert.equal(referred.items.find(item => item.inn === company.inn)?.manager, firstEmail)
  assert.equal(referred.totals.visits, a.totals.visits + 1)
  assert.equal(referred.totals.registrations, a.totals.registrations + 1)
  assert.equal(referred.totals.clients, a.totals.clients + 1)

  const sourceB = await referralVisit(b.referral)
  const returning = await loginAfterCooldown(partnerEmail, sourceB)
  assert.equal((await api.request('/company', post(company, returning))).status, 200)
  assert.equal((await report(second)).totals.registrations, b.totals.registrations)
  const secondPartner = await login('same-company@example.test', await referralVisit(b.referral))
  assert.equal((await api.request('/company', post(company, secondPartner))).status, 200)
  const afterRepeat = await report(second)
  assert.equal(afterRepeat.totals.visits, b.totals.visits + 2)
  assert.equal(afterRepeat.totals.registrations, b.totals.registrations + 1)
  assert.equal(afterRepeat.totals.clients, b.totals.clients)
  assert.ok(!afterRepeat.items.some(item => item.inn === company.inn))
  assert.equal((await report(first)).items.filter(item => item.inn === company.inn).length, 1)
  assert.equal((await api.request('/sales', post({ manager: firstEmail }, second))).status, 403)

  const findCompany = async (filter: ReportFilter) => (await report(lead, { view: 'clients', page: 1, ...filter }))
    .items.find(item => item.inn === company.inn)
  assert.equal((await findCompany({ branch: 'Москва' }))?.manager, firstEmail)
  assert.equal(await findCompany({ branch: 'Санкт-Петербург' }), undefined)
  assert.equal((await findCompany({ q: 'фонарики' }))?.inn, company.inn)
  assert.equal(await findCompany({ q: 'other-company' }), undefined)
  assert.equal((await findCompany({ manager: firstEmail }))?.manager, firstEmail)

  await referralVisit(a.referral)
  const companyFilter = { client: company.inn }
  const companyFunnel = await report(first, companyFilter)
  assert.deepEqual(companyFunnel.totals, { ...emailFunnel.totals, visits: 2, registrations: 2 })
  assert.deepEqual((await report(lead, { ...companyFilter, manager: firstEmail, branch: 'Москва' })).totals, companyFunnel.totals)
  assert.deepEqual((await report(adminCookie, companyFilter)).totals, companyFunnel.totals)
  const noClient = { visits: 0, registrations: 0, clients: 0, campaigns: 0, signed: 0, sales: 0, paid: 0, unpaid: 0 }
  for (const [cookie, filter] of [
    [first, { client: partnerEmail }],
    [second, companyFilter],
    [lead, { ...companyFilter, branch: 'Санкт-Петербург' }],
    [lead, { ...companyFilter, manager: secondEmail }],
  ] as const) {
    const hidden = await report(cookie, filter)
    assert.deepEqual(hidden.totals, noClient)
    assert.deepEqual(hidden.items, [])
    assert.equal(hidden.total, 0)
  }
  assert.equal((await api.request('/sales', post({ client: company.inn.slice(0, -1) }, first))).status, 400)
  for (const stage of ['signed', 'sales', 'paid'] as const) {
    const clients = await report(first, { ...companyFilter, stage })
    assert.deepEqual(clients.items, companyFunnel.items)
    assert.deepEqual(clients.totals, companyFunnel.totals)
  }

  const direct = { inn: '0000000018', company: 'Прямое обращение', addr: '' }
  const directEmail = 'direct-client@example.test'
  await login(directEmail)
  assert.equal((await api.request('/sales/assign', post({ email: directEmail, manager: firstEmail }, lead))).status, 204)
  const assignedEmail = await report(first, { client: directEmail })
  assert.equal(assignedEmail.items[0]?.email, directEmail)
  assert.deepEqual(assignedEmail.totals, { ...emailFunnel.totals, visits: 0 })
  const unassignedPartner = await login('unassigned-client@example.test')
  assert.equal((await api.request('/company', post(direct, unassignedPartner))).status, 200)
  const unassigned = await report(lead, { view: 'clients', manager: 'unassigned' })
  assert.equal(unassigned.items.find(item => item.inn === direct.inn)?.manager, null)
  const assign = (cookie: string, inn: string, manager = secondEmail) => api.request('/sales/assign', post({ manager, inn }, cookie))
  assert.equal((await assign(first, company.inn)).status, 403)
  assert.equal((await assign(lead, company.inn)).status, 204)
  assert.equal((await assign(adminCookie, direct.inn)).status, 204)
  assert.equal((await findCompany({ branch: 'Санкт-Петербург' }))?.manager, secondEmail)
  assert.ok(!(await report(first)).items.some(item => item.inn === company.inn))
  const former = await report(first, companyFilter)
  assert.deepEqual(former.totals, noClient)
  assert.deepEqual(former.items, [])
  assert.deepEqual((await report(second, companyFilter)).totals, companyFunnel.totals)
  assert.deepEqual((await report(second, { client: direct.inn })).totals, { ...emailFunnel.totals, visits: 0 })
  const transferred = await report(second)
  for (const inn of [company.inn, direct.inn]) {
    assert.equal(transferred.items.find(item => item.inn === inn)?.manager, secondEmail)
  }

  async function loginAfterCooldown(email: string, source = '') {
    now += 60_001
    return login(email, source)
  }
})

void test('TC3. Первая публикация считается продажей, оплата не меняет статус кампании', async t => {
  let now = Math.ceil(Date.now() / 86_400_000) * 86_400_000 + 9 * 3_600_000
  t.mock.method(Date, 'now', () => now)
  const managerEmail = 'campaign-manager@beeline.ru'
  const manager = await login(managerEmail)
  const email = 'sales-campaign@example.test'
  const partner = await login(email, await referralVisit((await report(manager)).referral))
  const company = { inn: '7701000001', company: 'Кофейня', addr: 'Москва, ул. Первая, 12' }
  const firstSavedAt = now
  assert.equal((await api.request('/company', post(company, partner))).status, 200)
  const contract = randomUUID()
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yFYcAAAAASUVORK5CYII='
  const promo = {
    code: 'SALES20', off: '20', cond: 'на первую покупку', site: 'shop.example.test', till: '2099-07-01',
    fee: '9', check: '2500', via: 'постбэк', design: 'coffee-teal.png',
    addresses: [company.addr], online: false, mode: 'manual', area: 'весь город', city: 'Москва',
    gender: 'женщины', terms: 'Только по будням', photo: { name: 'кофейня.png', src: 'data:image/png;base64,' + png },
  } satisfies Promo
  const bankAccount = '40702810000000000001'
  const contractFile = 'закрытый-договор.pdf'
  const document = Buffer.from('Закрытые сведения из договора')
  db.prepare('insert into campaign_contracts(id,email,inn,company,created_at,details,attachment_name,document) values (?,?,?,?,?,?,?,?)')
    .run(contract, email, company.inn, company.company, now, JSON.stringify({ account: bankAccount }), contractFile, document)
  const submission = await api.request('/campaigns', post({ key: contract, inn: company.inn, promo, awaitSignature: true }, partner))
  assert.equal(submission.status, 201, await submission.clone().text())
  const { id } = await responseJson<{ id: string }>(submission)
  const index = async (view: 'campaigns' | 'unpaid', stage?: ReportFilter['stage']) => {
    const data = await report(manager, { view, client: company.inn, stage })
    return { totals: data.totals, campaign: data.items.find(item => item.campaign?.id === id)?.campaign }
  }
  const move = (status: 'published' | 'stopped') => moveCampaign(id, moderatorEmail, { status, version: readReview(id).version })
  const review = (reviewed: boolean, erid: string, paid = false) => updateReview(id, moderatorEmail, { reviewed, erid, paid, version: readReview(id).version })

  const pending = await index('campaigns')
  assert.equal(pending.campaign?.status, 'contract')
  assert.equal(pending.campaign.publishedAt, null)
  assert.equal(pending.campaign.signed, false)
  assert.deepEqual(pending.totals, {
    visits: 1, registrations: 1, clients: 1, campaigns: 1, signed: 0, sales: 0, paid: 0, unpaid: 0,
  })
  for (const stage of ['signed', 'sales', 'paid'] as const) {
    assert.deepEqual(await index('campaigns', stage), { totals: pending.totals, campaign: undefined })
  }
  assert.equal((await api.request('/sales', post({ view: 'campaigns', stage: 'invalid' }, manager))).status, 400)
  assert.equal(move('published').status, 422)
  assert.equal(review(true, 'ExampleErid').status, 422)

  db.prepare('update campaign_contracts set signed_at=? where id=?').run(now, contract)
  const signed = await index('campaigns')
  assert.equal(signed.totals.signed, pending.totals.signed + 1)
  assert.equal(signed.campaign?.signed, true)
  assert.deepEqual(await index('campaigns', 'signed'), signed)
  assert.deepEqual(await index('campaigns', 'sales'), { totals: signed.totals, campaign: undefined })
  assert.ok('review' in review(false, 'ExampleErid'))
  assert.equal(move('published').status, 422)
  assert.ok('review' in review(true, ''))
  assert.equal(move('published').status, 422)
  assert.equal(readReview(id).paid, false)

  assert.ok('review' in review(true, 'ExampleErid'))
  assert.ok('review' in move('published'))
  const published = await index('campaigns')
  assert.equal(published.campaign?.status, 'published')
  assert.equal(published.campaign.paid, false)
  assert.ok(published.campaign.publishedAt)
  assert.equal(published.totals.sales, pending.totals.sales + 1)
  assert.equal(published.totals.unpaid, pending.totals.unpaid + 1)
  assert.deepEqual(await index('campaigns', 'sales'), published)
  assert.deepEqual(await index('campaigns', 'paid'), { totals: published.totals, campaign: undefined })
  assert.equal((await index('unpaid')).campaign?.id, id)

  now += 1_000
  assert.ok('review' in move('stopped'))
  const stopped = await index('campaigns')
  assert.equal(stopped.campaign?.status, 'stopped')
  assert.equal(stopped.totals.sales, published.totals.sales)
  now += 1_000
  assert.ok('review' in move('published'))
  const resumed = await index('campaigns')
  assert.equal(resumed.campaign?.status, 'published')
  assert.equal(resumed.totals.sales, published.totals.sales)
  assert.equal(resumed.campaign.publishedAt, published.campaign.publishedAt)
  assert.equal((await index('unpaid')).campaign?.id, id)

  const forbiddenPayment = await staff.request('/api/v4/staff/submissions/' + id + '/review',
    post({ reviewed: true, erid: 'ExampleErid', paid: true, version: readReview(id).version }, manager))
  assert.equal(forbiddenPayment.status, 401)
  assert.equal((await index('unpaid')).campaign?.paid, false)
  assert.ok('review' in review(true, 'ExampleErid', true))
  const settled = await index('campaigns')
  const settledCampaign = settled.campaign
  assert.ok(settledCampaign)
  assert.equal(settledCampaign.status, 'published')
  assert.equal(settledCampaign.paid, true)
  assert.equal(settled.totals.sales, published.totals.sales)
  assert.equal(settled.totals.paid, published.totals.paid + 1)
  assert.deepEqual(await index('campaigns', 'paid'), settled)
  assert.equal((await index('unpaid')).campaign, undefined)

  now += 5 * 60_000
  const admin = await login(adminEmail)
  const moderator = await login(moderatorEmail)
  const leadEmail = 'campaign-lead@beeline.ru'
  const lead = await login(leadEmail)
  const replacementEmail = 'campaign-replacement@beeline.ru'
  const replacement = await login(replacementEmail)
  assert.equal((await api.request('/sales/team', post({ email: leadEmail, role: 'lead' }, admin))).status, 204)
  assert.equal((await api.request('/sales/team', post({ email: managerEmail, branch: 'Москва' }, admin))).status, 204)
  assert.equal((await api.request('/sales/team', post({ email: replacementEmail, branch: 'Санкт-Петербург' }, admin))).status, 204)
  const setLeadBranch = async (branch: string) => {
    assert.equal((await api.request('/sales/team', post({ email: leadEmail, branch }, admin))).status, 204)
  }
  const overviewRequest = (cookie: string, query = 'days=7&compare=1') => api.request('/sales/overview?' + query, get(cookie))
  const overview = async (query?: string) => {
    const response = await overviewRequest(lead, query)
    assert.equal(response.status, 200, await response.clone().text())
    return responseJson<SalesBranchOverview>(response)
  }
  const branchCounts = { companies: 1, campaigns: 1, sales: 1, paid: 1 }
  const emptyCounts = { companies: 0, campaigns: 0, sales: 0, paid: 0 }

  await t.test('TC8. Обзор ограничен филиалом руководителя и учитывает первое сохранение ИНН', async () => {
    for (const cookie of [manager, partner, moderator, admin]) {
      assert.equal((await overviewRequest(cookie)).status, 403)
    }
    assert.equal((await overviewRequest(lead,'days=999')).status,400)
    const unassigned = await overview()
    assert.equal(unassigned.branch, '')
    assert.deepEqual(unassigned.current.series, [])
    assert.deepEqual(unassigned.recent, [])

    await setLeadBranch('Москва')
    const moscow = await overview()
    assert.equal(moscow.branch, 'Москва')
    assert.deepEqual(moscow.current.series, [...Array.from({length:6},()=>emptyCounts), branchCounts])
    assert.ok(moscow.previous)
    assert.equal(moscow.current.startAt - moscow.previous.startAt, 7 * 86_400_000)
    assert.deepEqual(moscow.previous.series, Array.from({length:7},()=>emptyCounts))
    assert.deepEqual(moscow.recent.map(event => [event.id, event.submittedAt]), [[id, firstSavedAt]])
    assert.deepEqual(await overview('days=7&compare=1&branch=Санкт-Петербург'), moscow)

    now += 3_600_000
    assert.equal((await api.request('/company', post({ ...company, company: 'Кофейня у дома' }, partner))).status, 200)
    const { current } = await overview('days=1')
    const firstSavedHour = Math.floor((firstSavedAt - current.startAt) / current.step)
    assert.deepEqual(current.series[firstSavedHour], branchCounts)
    assert.deepEqual(current.series[firstSavedHour + 1], emptyCounts)

    await setLeadBranch('Санкт-Петербург')
    assert.equal((await overview()).branch, 'Санкт-Петербург')
    assert.deepEqual((await overview()).recent, [])
    await setLeadBranch('Москва')
    assert.equal((await api.request('/sales/team', post({ email: managerEmail, branch: 'Санкт-Петербург' }, admin))).status, 204)
    assert.deepEqual((await overview()).current.series, Array.from({length:7},()=>emptyCounts))
    assert.equal((await api.request('/sales/team', post({ email: managerEmail, branch: 'Москва' }, admin))).status, 204)
  })
  const detailPath = '/sales/campaigns/' + id
  const detail = async (cookie: string) => {
    const response = await api.request(detailPath, get(cookie))
    assert.equal(response.status, 200, await response.clone().text())
    const body = await response.text()
    for (const privateValue of [bankAccount, contractFile, document.toString(), document.toString('base64'), png]) {
      assert.ok(!body.includes(privateValue))
    }
    const result = JSON.parse(body) as SalesCampaignDetails
    assert.ok(result.card.image.endsWith(detailPath + '/offer-image'))
    const image = await api.request(detailPath + '/offer-image', get(cookie))
    assert.equal(image.status, 200)
    assert.equal(image.headers.get('Content-Type'), 'image/png')
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), Buffer.from(png, 'base64'))
    return result
  }

  await t.test('TC6. Карточка и изображение доступны по роли и закреплению', async () => {
    const campaign = await detail(manager)
    assert.equal(campaign.inn, company.inn)
    assert.equal(campaign.email, email)
    assert.equal(campaign.manager, managerEmail)
    assert.equal(campaign.branch, 'Москва')
    assert.equal(campaign.status, 'published')
    assert.equal(campaign.submittedAt, settledCampaign.submittedAt)
    assert.equal(campaign.publishedAt, settledCampaign.publishedAt)
    assert.equal(campaign.signed, true)
    assert.equal(campaign.reviewed, true)
    assert.equal(campaign.paid, true)
    assert.equal(campaign.card.offer.title, promo.cond)
    assert.equal(campaign.card.offer.promo, promo.code)
    assert.equal(campaign.card.offer.until, promo.till)
    assert.equal(campaign.terms, promo.terms)
    assert.equal(campaign.city, promo.city)
    assert.deepEqual(campaign.audience, [1, 1, 0, 0, 0])
    assert.deepEqual(await detail(lead), campaign)

    const absentPath = '/sales/campaigns/' + randomUUID()
    for (const suffix of ['', '/offer-image']) {
      const absent = await api.request(absentPath + suffix, get(replacement))
      const outside = await api.request(detailPath + suffix, get(replacement))
      assert.equal(absent.status, 404)
      assert.equal(outside.status, 404)
      assert.equal(await outside.text(), await absent.text())
      for (const cookie of [partner, moderator]) {
        assert.equal((await api.request(detailPath + suffix, get(cookie))).status, 403)
      }
    }
  })

  assert.ok('review' in move('stopped'))
  db.prepare("update v4_submissions set data=json_set(data,'$.offer.until','2000-01-01') where id=?").run(id)
  assert.equal(move('published').status, 422)
  assert.equal((await index('campaigns')).campaign?.status, 'archived')

  assert.equal((await api.request('/sales/assign', post({ inn: company.inn, manager: replacementEmail }, admin))).status, 204)
  await t.test('TC8. Передача клиента переносит историю в филиал нового менеджера', async () => {
    const moscow = await overview()
    assert.deepEqual(moscow.current.series, Array.from({length:7},()=>emptyCounts))
    assert.deepEqual(moscow.recent, [])
    await setLeadBranch('Санкт-Петербург')
    const transferred = await overview()
    assert.deepEqual(transferred.recent.map(event => [event.id, event.submittedAt]), [[id, firstSavedAt]])
    assert.equal(transferred.current.series[6]?.campaigns, 1)
    assert.equal(transferred.current.series[6]?.sales, 1)
    assert.equal(transferred.current.series[6]?.paid, 1)
  })
  await t.test('TC6. После передачи клиента прежний менеджер теряет доступ к карточке и изображению', async () => {
    for (const suffix of ['', '/offer-image']) {
      assert.equal((await api.request(detailPath + suffix, get(manager))).status, 404)
    }
    const campaign = await detail(replacement)
    assert.equal(campaign.manager, replacementEmail)
    assert.equal(campaign.branch, 'Санкт-Петербург')
    assert.equal(campaign.publishedAt, settledCampaign.publishedAt)
    assert.deepEqual(await detail(lead), campaign)
  })
  const filter = { view: 'campaigns', client: company.inn, stage: 'paid' } as const
  const former = await report(manager, filter)
  assert.deepEqual(former.items, [])
  assert.equal(former.total, 0)
  assert.deepEqual(former.totals, {
    visits: 0, registrations: 0, clients: 0, campaigns: 0, signed: 0, sales: 0, paid: 0, unpaid: 0,
  })
  const transferred = await report(replacement, filter)
  assert.equal(transferred.items[0]?.campaign?.id, id)
  assert.deepEqual(transferred.totals, settled.totals)
})

void test('TC9. Предложения показывают филиал и руководителей только администратору', async t => {
  const now = Date.now() + 3 * 86_400_000
  t.mock.method(Date, 'now', () => now)
  const admin = await login(adminEmail)
  const moderator = await login(moderatorEmail)
  const managers = ['catalog-omsk@beeline.ru', 'catalog-tomsk@beeline.ru', 'catalog-other@beeline.ru']
  const leads = ['catalog-z@beeline.ru', 'catalog-a@beeline.ru', 'catalog-b@beeline.ru']
  for (const email of [...managers, ...leads]) await login(email)
  const update = async (email: string, fields: object) => {
    assert.equal((await api.request('/sales/team', post({ email, ...fields }, admin))).status, 204)
  }
  for (const [i, branch] of ['Омская область', 'Томская область', 'Краснодарский край'].entries()) await update(managers[i], { branch })
  for (const [i, branch] of ['Омская область', 'Омская область', 'Томская область'].entries()) {
    await update(leads[i], { role: 'lead' })
    await update(leads[i], { branch })
  }
  const insert = db.prepare('insert into v4_submissions(id,draft_id,digest,data,submitted_at,mail_next_at) values(?,?,?,?,?,?)')
  const assign = db.prepare('insert into sales_owners(inn,manager) values(?,?)')
  function addOffer(inn:string) {
    const id = randomUUID()
    const draft = emptyCampaignDraft()
    const data = { ...draft, business: { ...draft.business, inn, name: 'Проверка каталога TC9 ' + inn } }
    insert.run(id, id, 'fixture', JSON.stringify(data), Date.now(), Date.now())
    return id
  }
  for (const [i, inn] of ['7701000901', '7701000902', '7701000903', '7701000904'].entries()) {
    addOffer(inn)
    if (i < managers.length) assign.run(inn, managers[i])
  }
  const request = (cookie: string, sort = '', offset = 0) => staff.request('/api/v4/staff/offers?' +
    new URLSearchParams({q:'Проверка каталога TC9', sort, offset:String(offset)}).toString(), get(cookie))
  const items = async (cookie: string, sort = '', offset = 0) => {
    const response = await request(cookie, sort, offset)
    assert.equal(response.status, 200, await response.clone().text())
    return (await responseJson<{ items: CatalogListItem[] }>(response)).items
  }
  const rows = await items(admin)
  assert.equal(rows.length, 4)
  assert.deepEqual(rows.map(row => [row.branch, row.leads]).sort(), [
    ['', []], ['Краснодарский край', []], ['Омская область', [leads[1], leads[0]]], ['Томская область', [leads[2]]],
  ].sort())
  assert.deepEqual(rows.map(row=>row.manager).sort(), ['', ...managers].sort())
  for (const [sort, expected] of [
    ['branch', ['Краснодарский край', 'Омская область', 'Томская область', '']],
    ['-branch', ['Томская область', 'Омская область', 'Краснодарский край', '']],
    ['lead', [leads[1], leads[2], '', '']],
    ['-lead', [leads[2], leads[1], '', '']],
  ] as const) {
    const sorted = await items(admin, sort)
    assert.deepEqual(sorted.map(row => sort.endsWith('branch') ? row.branch : row.leads?.[0] ?? ''), expected)
    assert.equal((await request(moderator, sort)).status, 403)
  }
  for (const [sort, expected] of [
    ['manager', [...managers].sort().concat('')],
    ['-manager', [...managers].sort().reverse().concat('')],
  ] as const) {
    assert.deepEqual((await items(admin, sort)).map(row=>row.manager), expected)
    assert.equal((await request(moderator, sort)).status, 403)
  }
  for (const row of await items(moderator)) {
    assert.equal('branch' in row, false)
    assert.equal('leads' in row, false)
    assert.equal('manager' in row, false)
  }
  assert.equal((await request(admin, 'unknown')).status, 400)
  for (let i=0; i<40; i++) addOffer('7701000901')
  const first = await items(admin, 'branch'), second = await items(admin, 'branch', 40)
  assert.equal(first.length, 40)
  assert.equal(new Set([...first, ...second].map(row=>row.key)).size, 44)
  assert.deepEqual(second.map(row=>row.branch), ['Омская область', 'Омская область', 'Томская область', ''])
  for (const sort of ['manager', '-manager']) {
    const page = await items(admin, sort), next = await items(admin, sort, 40)
    const expected = [...Array<string>(41).fill(managers[0]), managers[2], managers[1]].sort()
    if (sort === '-manager') expected.reverse()
    assert.deepEqual([...page, ...next].map(row=>row.manager), [...expected, ''])
  }

  await t.test('TC11. Отбор предложений по сотрудникам продаж', async () => {
    const unassigned = 'catalog-no-branch@beeline.ru'
    await login(unassigned)
    const expired = addOffer('7701000905')
    assign.run('7701000905', unassigned)
    db.prepare("update v4_submissions set data=json_set(data,'$.offer.until','2000-01-01') where id=?").run(expired)
    const search = (cookie: string, filter: object) => staff.request('/api/v4/staff/offers/search', post(filter, cookie))
    const list = async (filter: object) => {
      const response = await search(admin, { q:'Проверка каталога TC9', ...filter })
      assert.equal(response.status, 200, await response.clone().text())
      return responseJson<{ items: CatalogListItem[]; total: number }>(response)
    }
    assert.equal((await search(moderator, {})).status, 403)
    for (const sort of ['manager', '-manager']) assert.equal((await search(moderator, {sort})).status, 403)
    for (const filter of [{branch:'Казань'}, {lead:42}, {manager:[]}, {offset:-1}, {sort:'unknown'}]) {
      assert.equal((await search(admin, filter)).status, 400)
    }
    for (const filter of [{branch:'Омская область'}, {lead:leads[0]}, {lead:leads[1]}, {manager:managers[0]}]) {
      const page = await list({ ...filter, sort:'branch' })
      const next = await list({ ...filter, sort:'branch', offset:40 })
      assert.equal(page.total, 41)
      assert.equal(next.total, 41)
      assert.equal(page.items.length, 40)
      assert.equal(next.items.length, 1)
      assert.equal(new Set([...page.items, ...next.items].map(row=>row.key)).size, 41)
    }
    const noBranch = await list({manager:unassigned, sort:'manager'})
    assert.equal(noBranch.total, 1)
    assert.equal(noBranch.items[0]?.manager, unassigned)
    assert.equal(noBranch.items[0]?.branch, '')
    const all = [...await items(admin, 'manager'), ...await items(admin, 'manager', 40)]
    assert.ok(all.some(row=>row.manager === unassigned && row.branch === ''))
    for (const sort of ['manager', '-manager']) {
      const page = await list({sort}), next = await list({sort,offset:40})
      assert.equal(page.total, 45)
      assert.equal(next.total, 45)
      assert.equal(next.items.length, 5)
      const expected = [...Array<string>(41).fill(managers[0]), managers[1], managers[2], unassigned].sort()
      if (sort === '-manager') expected.reverse()
      assert.deepEqual([...page.items, ...next.items].map(row=>row.manager), [...expected, ''])
    }
    assert.equal((await list({manager:unassigned, branch:'Омская область'})).total, 0)
    assert.equal((await list({lead:leads[0], manager:managers[1]})).total, 0)
    const matching = await list({q:'7701000905', status:'expired', manager:unassigned, sort:'-lead'})
    assert.equal(matching.total, 1)
    assert.equal(matching.items[0]?.key, expired)
    assert.equal((await list({q:'7701000905', status:'unpublished'})).total, 0)
    await update(managers[1], {branch:'Омская область'})
    assert.equal((await list({lead:leads[0]})).total, 42)
    assert.equal((await list({branch:'Омская область',lead:leads[0],manager:managers[1]})).total, 1)
    assert.equal((await list({lead:leads[2]})).total, 0)
  })
})

void test('TC12. Кампании и сводка учитывают отбор по продажам', async t => {
  const now = Date.now() + 4 * 86_400_000
  t.mock.method(Date, 'now', () => now)
  const admin = await login(adminEmail), moderator = await login(moderatorEmail)
  const managers = ['board-z@beeline.ru', 'board-a@beeline.ru']
  const leads = ['board-lead-amur@beeline.ru', 'board-lead-kurgan@beeline.ru']
  const branches = ['Амурская область', 'Курганская область']
  for (const email of [...managers, ...leads]) await login(email)
  for (let i=0; i<2; i++) {
    for (const email of [managers[i], leads[i]]) {
      assert.equal((await api.request('/sales/team', post({email,branch:branches[i]}, admin))).status, 204)
    }
    assert.equal((await api.request('/sales/team', post({email:leads[i],role:'lead'}, admin))).status, 204)
  }
  const insert = db.prepare('insert into v4_submissions(id,draft_id,digest,data,submitted_at,mail_next_at) values(?,?,?,?,?,0)')
  const owner = db.prepare('insert into sales_owners(inn,manager) values(?,?)')
  const ids: string[] = []
  for (let i=0; i<13; i++) {
    const id=randomUUID(), inn='7702000'+String(i).padStart(3,'0')
    const draft=emptyCampaignDraft()
    const data={...draft,business:{...draft.business,inn,name:`Кампания TC12 ${i}`},email:'board-partner@example.test'}
    insert.run(id,id,'fixture',JSON.stringify(data),now+i)
    owner.run(inn,managers[i<12?0:1])
    ids.push(id)
  }
  const client='board-client@example.test', contractEmail='board-contract@example.test', contract=randomUUID()
  const account=db.prepare('insert into mvp_accounts(email) values(?)')
  account.run(client); account.run(contractEmail)
  db.prepare('insert into partner_authorizations(email,authorized_at) values(?,?)').run(client,now)
  db.prepare('insert into sales_referrals(email,manager) values(?,?)').run(client,managers[0])
  db.prepare('insert into campaign_contracts(id,email,inn,company,created_at) values(?,?,?,?,?)')
    .run(contract,contractEmail,'7702000999','Договор TC12',now)
  owner.run('7702000999',managers[0])
  const request = (path:string, filter:object, cookie=admin) => staff.request('/api/v4/staff/'+path,post(filter,cookie))
  const read = async <T>(path:string, filter:object) => {
    const response=await request(path,filter)
    assert.equal(response.status,200,await response.clone().text())
    return responseJson<T>(response)
  }
  for (let i=0; i<2; i++) {
    const filter={branch:branches[i],lead:leads[i],manager:managers[i]}
    const board=await read<BoardCard[]>('board',filter)
    assert.equal(board.length,i===0?14:1)
    if (i===0) {
      assert.ok(board.some(row=>row.kind==='client' && row.email===client && !row.inn))
      assert.ok(board.some(row=>row.kind==='contract' && row.id===contract))
    }
    const page=await read<DashboardList>('dashboard/rows',{...filter,sort:'name'})
    assert.equal(page.total,board.length)
    const next=await read<DashboardList>('dashboard/rows',{...filter,sort:'name',page:2})
    assert.equal(new Set([...page.items,...(page.total>10?next.items:[])].map(row=>row.id)).size,board.length)
    const overview=await read<DashboardOverview>('dashboard',filter)
    assert.equal(overview.groups.reduce((sum,g)=>sum+g.count,0),i===0?12:1)
    assert.deepEqual(overview.recent.map(row=>row.id),i===0?ids.slice(7,12).reverse():[ids[12]])
    assert.equal(overview.funnel?.filter(row=>row.status==='authorization').reduce((n,row)=>n+row.count,0),i===0?1:0)
    for (const path of ['board','dashboard','dashboard/rows']) {
      assert.equal((await request(path,filter,moderator)).status,403)
      assert.equal((await request(path,{branch:'Казань'})).status,400)
    }
  }
  assert.equal((await read<DashboardList>('dashboard/rows',{branch:branches[0],manager:managers[1]})).total,0)
  assert.equal((await read<DashboardList>('dashboard/rows',{branch:branches[0],q:'Договор TC12',status:'contract'})).total,1)

  await t.test('TC13. Столбцы и сортировка продаж доступны только администратору', async () => {
    const secondLead='board-lead-second@beeline.ru'
    await login(secondLead)
    for (const fields of [{role:'lead'}, {branch:branches[0]}]) {
      assert.equal((await api.request('/sales/team',post({email:secondLead,...fields},admin))).status,204)
    }
    const emptyIds=[randomUUID(),randomUUID()].sort().reverse()
    for (const id of emptyIds) {
      const draft=emptyCampaignDraft()
      insert.run(id,id,'fixture',JSON.stringify({...draft,business:{...draft.business,name:'Кампания TC12 без ответственного'},
        email:'board-partner@example.test'}),now+20)
    }
    const first=ids.slice(0,12).reverse(), second=[ids[12]]
    const firstLeads=[leads[0],secondLead].sort()
    for (const sort of ['branch','lead','manager','-branch','-lead','-manager']) {
      const page=await read<DashboardList>('dashboard/rows',{q:'Кампания TC12',sort})
      const next=await read<DashboardList>('dashboard/rows',{q:'Кампания TC12',sort,page:2})
      assert.equal(page.total,15)
      assert.equal(next.total,15)
      const rows=[...page.items,...next.items]
      // Порядок адресов менеджеров обратен порядку филиалов.
      const secondFirst=sort.startsWith('-')!==sort.endsWith('manager')
      assert.deepEqual(rows.map(row=>row.id), secondFirst ? [...second,...first,...emptyIds] : [...first,...second,...emptyIds])
      for (const row of rows) {
        const index=first.includes(row.id)?0:second.includes(row.id)?1:-1
        assert.equal(row.branch,index<0?'':branches[index])
        assert.equal(row.manager,index<0?'':managers[index])
        assert.deepEqual(row.leads,index<0?[]:index===0?firstLeads:[leads[1]])
      }
      assert.equal((await request('dashboard/rows',{sort},moderator)).status,403)
    }
    const filtered=await read<DashboardList>('dashboard/rows',{branch:branches[0],sort:'manager'})
    assert.ok(filtered.items.some(row=>row.kind==='campaign'))
    const full=await read<DashboardList>('dashboard/rows',{branch:branches[0],q:'Договор TC12'})
    assert.equal(full.items[0]?.manager,managers[0])
    assert.deepEqual(full.items[0]?.leads,firstLeads)
    const clientPage=await read<DashboardList>('dashboard/rows',{branch:branches[0],q:client})
    assert.equal(clientPage.items[0]?.manager,managers[0])
    assert.deepEqual(clientPage.items[0]?.leads,firstLeads)
    const moderatorRows=await request('dashboard/rows',{q:'Кампания TC12'},moderator)
    assert.equal(moderatorRows.status,200)
    const moderatorList=await responseJson<DashboardList>(moderatorRows)
    assert.equal(moderatorList.total,15)
    for (const row of moderatorList.items) {
      for (const field of ['branch','leads','manager']) assert.equal(field in row,false)
    }
    const partner=await login('board-partner@example.test')
    const partnerRows=await api.request('/dashboard/rows',post({q:'Кампания TC12'},partner))
    assert.equal(partnerRows.status,200)
    const partnerList=await responseJson<DashboardList>(partnerRows)
    assert.ok(partnerList.items.length>0)
    for (const row of partnerList.items) {
      for (const field of ['branch','leads','manager']) assert.equal(field in row,false)
    }
    for (const sort of ['branch','lead','manager','-branch','-lead','-manager']) {
      assert.equal((await api.request('/dashboard/rows',post({sort},partner))).status,403)
    }
  })
})
