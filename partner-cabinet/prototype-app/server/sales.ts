import { randomBytes } from 'node:crypto'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { setCookie } from 'hono/cookie'
import { db } from './db.ts'
import { requestObject } from './json-data.ts'
import { salesRegions } from '../shared/sales-regions.ts'
import type { MvpSession } from '../shared/mvp-promo.ts'
import type { SalesRole } from '../shared/sales.ts'

db.exec(`
  create table if not exists sales_members (
    email text primary key references mvp_accounts(email) on delete cascade,
    code text not null unique, role text not null default 'manager' check(role in ('manager','lead')),
    branch text not null default '', visits integer not null default 0
  );
  create table if not exists sales_referrals (
    email text primary key references partner_authorizations(email) on delete cascade,
    manager text not null references sales_members(email)
  );
  create table if not exists sales_owners (
    inn text primary key, manager text not null references sales_members(email)
  );
  create index if not exists sales_by_manager on sales_owners(manager,inn);
  create index if not exists sales_company_inn on partner_companies(inn);
  create table if not exists sales_changes (
    id integer primary key, actor text not null, action text not null, subject text not null,
    previous text, value text not null, changed_at integer not null
  );
`)

// У сотрудников модерации свой список доступа. Домен сам по себе прав модератора не даёт.
export function salesRole(email: string): SalesRole | undefined {
  if (!email.endsWith('@beeline.ru')) return undefined
  return db.prepare('select role from sales_members where email=?').get(email)?.role === 'lead' ? 'lead' : 'manager'
}

export function registerManager(email: string) {
  db.prepare('insert or ignore into sales_members(email,code) values (?,?)')
    .run(email, randomBytes(18).toString('base64url'))
}

const codePattern = /^[\w-]{24}$/
export const referralCookie = 'sales_ref'
export const referralOptions = {
  path: '/api/mvp', httpOnly: true, sameSite: 'Lax' as const,
  secure: process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === 'true',
}
export const referral = new Hono().post('/', bodyLimit({maxSize: 1024}), async c => {
  const code = (await requestObject(c.req))?.code
  if (typeof code === 'string' && codePattern.test(code)) {
    const found = db.prepare('update sales_members set visits=visits+1 where code=?').run(code)
    if (found.changes) setCookie(c, referralCookie, code, referralOptions)
  }
  return c.body(null, 204)
})

export function registerPartner(email: string, now: number, code: string | undefined) {
  db.prepare('insert into partner_authorizations values (?,?)').run(email, now)
  if (code && codePattern.test(code)) {
    db.prepare('insert into sales_referrals select ?,email from sales_members where code=?').run(email, code)
  }
}

export function bindNewCompany(email: string, inn: string) {
  // Ввод известного ИНН не даёт доступа к существующей компании, даже если у неё ещё нет менеджера.
  db.prepare(`insert or ignore into sales_owners(inn,manager)
    select :inn,manager from sales_referrals where email=:email
    and not exists (select 1 from partner_companies where inn=:inn)
    and not exists (select 1 from v4_submissions where json_extract(data,'$.business.inn')=:inn)`).run({inn,email})
}

type Env = { Variables: { session: MvpSession } }
const small = bodyLimit({maxSize: 2048})
const forbidden = {message:'Вам недоступно это действие.'}
const invalid = {message:'Проверьте выбранного сотрудника и параметры.'}
function change(actor: string, action: string, subject: string, value: string, read: string, write: string) {
  db.exec('begin immediate')
  try {
    const previous = db.prepare(read).get(subject)?.value ?? null
    if (previous !== value) {
      db.prepare(write).run(value,subject)
      db.prepare('insert into sales_changes(actor,action,subject,previous,value,changed_at) values (?,?,?,?,?,?)')
        .run(actor,action,subject,previous,value,Date.now())
    }
    db.exec('commit')
  } catch (error) { db.exec('rollback'); throw error }
}

export const sales = new Hono<Env>()

sales.post('/team', small, async c => {
  const body = await requestObject(c.req)
  const {email:actor,role} = c.var.session
  if (role !== 'admin' && (role !== 'lead' || body?.role !== undefined)) return c.json(forbidden,403)
  const email = body?.email
  if (!body || typeof email !== 'string' || !db.prepare(`select 1 from sales_members where email=?
    and not exists (select 1 from v4_staff_members m where m.email=sales_members.email)`).get(email)) return c.json(invalid,422)
  if (body.role !== undefined && body.branch === undefined && (body.role === 'manager' || body.role === 'lead')) {
    change(actor,'role',email,body.role,'select role value from sales_members where email=?','update sales_members set role=? where email=?')
  } else if (body.role === undefined && typeof body.branch === 'string' && (!body.branch || salesRegions.includes(body.branch))) {
    change(actor,'branch',email,body.branch,'select branch value from sales_members where email=?','update sales_members set branch=? where email=?')
  } else return c.json(invalid,422)
  return c.body(null,204)
})

sales.post('/assign',small,async c => {
  const body = await requestObject(c.req)
  const {email:actor,role} = c.var.session
  if (role !== 'admin' && role !== 'lead') return c.json(forbidden,403)
  const manager = body?.manager
  if (!body || typeof manager !== 'string' || !db.prepare(`select 1 from sales_members where email=? and role='manager'
    and not exists (select 1 from v4_staff_members where email=?)`).get(manager,manager)) return c.json(invalid,422)
  if (typeof body.inn === 'string' && body.email === undefined && body.inn &&
      db.prepare(`select 1 from partner_companies where inn=? union all select 1 from v4_submissions
        where json_extract(data,'$.business.inn')=? limit 1`).get(body.inn,body.inn)) {
    change(actor,'owner',body.inn,manager,'select manager value from sales_owners where inn=?',
      'insert into sales_owners(manager,inn) values (?,?) on conflict(inn) do update set manager=excluded.manager')
  } else if (typeof body.email === 'string' && body.inn === undefined &&
      db.prepare(`select 1 from partner_authorizations where email=? and not exists (select 1 from partner_companies where email=?)`).get(body.email,body.email)) {
    change(actor,'lead_owner',body.email,manager,'select manager value from sales_referrals where email=?',
      'insert into sales_referrals(manager,email) values (?,?) on conflict(email) do update set manager=excluded.manager')
  } else return c.json({message:'Обновите список клиентов и повторите назначение.'},422)
  return c.body(null,204)
})
