import { randomBytes } from 'node:crypto'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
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
