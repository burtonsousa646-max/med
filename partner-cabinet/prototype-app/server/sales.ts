import { randomBytes } from 'node:crypto'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { setCookie } from 'hono/cookie'
import { db } from './db.ts'
import { imageExtension, type IntakeData } from './campaign-intake.ts'
import { campaignCardCopy } from './market.ts'
import { campaignMarketCard } from '../shared/campaign-market.ts'
import { isModerationComplete } from '../shared/market.ts'
import { requestObject } from './json-data.ts'
import { normalizeCampaignEmail } from '../shared/campaign-draft.ts'
import { moscowDay } from '../shared/cabinet-dashboard.ts'
import { marketPeriod, type MarketRange } from '../shared/market-period.ts'
import { salesRegions } from '../shared/sales-regions.ts'
import type { MvpSession } from '../shared/mvp-promo.ts'
import type { SalesBranchOverview, SalesCampaignDetails, SalesMember, SalesReport, SalesRole, SalesRow } from '../shared/sales.ts'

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
  create table if not exists sales_company_arrivals (
    inn text primary key, first_at integer not null
  );
  insert or ignore into sales_company_arrivals(inn,first_at)
    select inn,coalesce(min(nullif(at_ms,0)),0) from (
      select inn,updated_at at_ms from partner_companies
      union all select inn,created_at from campaign_contracts
      union all select json_extract(data,'$.business.inn'),submitted_at from v4_submissions
    ) where inn<>'' group by inn;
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
  // Первое появление ИНН фиксируем в транзакции сохранения, независимо от реферальной ссылки.
  db.prepare('insert or ignore into sales_company_arrivals(inn,first_at) values (?,?)').run(inn,Date.now())
  // Ввод известного ИНН не даёт доступа к существующей компании, даже если у неё ещё нет менеджера.
  db.prepare(`insert or ignore into sales_owners(inn,manager)
    select :inn,manager from sales_referrals where email=:email
    and not exists (select 1 from partner_companies where inn=:inn)
    and not exists (select 1 from v4_submissions where json_extract(data,'$.business.inn')=:inn)`).run({inn,email})
}

const pageSize = 25
// Этап размещения и факт первой публикации независимы. История нужна также для кампаний до начала замеров.
const campaignSource = `with
  first_publication as (
    select submission_id id,min(created_at) at_ms from campaign_stage_events where stage='published' group by submission_id
  ),
  campaigns as (
    select s.id, s.submitted_at submittedAt, st.status, coalesce(p.paid,0) paid, k.id is not null hasContract, p.reviewed, coalesce(p.erid,'') erid,
      coalesce(f.at_ms,m.first_live,p.published_at) publishedAt,
      case when k.id is null then json_extract(s.data,'$.offerAccepted')=1 else k.signed_at is not null end signed,
      coalesce(json_extract(s.data,'$.business.inn'),'') inn, coalesce(json_extract(s.data,'$.business.name'),'') name,
      coalesce(json_extract(s.data,'$.offer.title'),'') title, coalesce(o.email,'') email
    from v4_submissions s join campaign_owners o using(id) join campaign_stage_state st using(id)
    left join market_publications p on p.submission_id=s.id left join market_measured_offers m using(id)
    left join first_publication f using(id) left join campaign_submission_contracts k on k.submission_id=s.id
  )`
const reportSource = campaignSource + `,
  directory as (
    select inn,email,json_extract(profile,'$.company') name,updated_at updated from partner_companies
    union all select inn,email,name,submittedAt from campaigns
  ),
  partners as (
    select a.email,a.authorized_at from partner_authorizations a
    where a.email not like '%@beeline.ru' and not exists (select 1 from v4_staff_members v where v.email=a.email)
  ),
  clients as (
    select d.inn,d.email,d.name,o.manager,d.updated from (
      select *,row_number() over(partition by inn order by updated desc,email,name) position from directory
    ) d left join sales_owners o using(inn) where position=1 and d.inn<>''
    union all
    select '',a.email,'',r.manager,a.authorized_at from partners a
      left join sales_referrals r using(email)
      where not exists (select 1 from directory d where d.email=a.email and d.inn<>'')
  ),
  visible as (
    select c.* from clients c left join sales_members t on t.email=c.manager
    where (:manager='' or coalesce(c.manager,'unassigned')=:manager) and (:branch='' or t.branch=:branch)
      and (:client='' or c.inn=:client or (c.inn='' and c.email=:client))
  ),
  deals as (
    select d.*,v.manager from campaigns d join visible v on v.inn=d.inn and d.inn<>''
  )`

function salesTeam(manager: string): SalesMember[] {
  return db.prepare(`select email,branch,role from sales_members
    where (?='' or email=?) and not exists (select 1 from v4_staff_members m where m.email=sales_members.email)
    order by email`).all(manager,manager) as SalesMember[]
}

type RequestedScope = { manager: string; branch: string; client: string }
function getReport(email: string, role: SalesReport['role'], scope: RequestedScope, view: string, q: string, page: number, stage: string): SalesReport {
  const team = salesTeam(role === 'manager' ? email : '')
  const code = role === 'admin' ? null : db.prepare('select code from sales_members where email=?').get(email)?.code
  const referral = typeof code === 'string' ? code : null
  // В карточке клиента считаем только подтверждённые переходы. Первое ручное
  // назначение без предыдущего менеджера не означает переход по ссылке.
  const totals = db.prepare(reportSource + `
    , client_accounts as (
      select a.email,r.manager from partners a left join sales_referrals r using(email)
      where :client<>'' and exists (
        select 1 from visible v where (v.inn='' and v.email=a.email) or exists (
          select 1 from directory d where d.inn=v.inn and d.email=a.email and d.inn<>''
        )
      )
    )
    select case when :client='' then
      (select coalesce(sum(visits),0) from sales_members
        where (:manager='' or email=:manager) and (:branch='' or branch=:branch))
      else (select count(*) from client_accounts a where a.manager is not null and not exists (
        select 1 from sales_changes c where c.action='lead_owner' and c.subject=a.email and c.previous is null
      )) end visits,
      case when :client='' then
        (select count(*) from partners a
          left join sales_referrals r using(email) left join sales_members t on t.email=r.manager
          where (:manager='' or coalesce(r.manager,'unassigned')=:manager) and (:branch='' or t.branch=:branch))
        else (select count(*) from client_accounts) end registrations,
      (select count(*) from visible) clients,
      count(*) campaigns,count(*) filter(where signed) signed,count(publishedAt) sales,
      count(*) filter(where paid and publishedAt is not null) paid,
      count(*) filter(where not paid and publishedAt is not null) unpaid from deals`).get(scope) as SalesReport['totals']
  const rows = view === 'clients'
    ? `select v.inn,v.email,v.name,v.manager,v.updated, count(d.id) campaigns,count(d.publishedAt) sales,
        count(*) filter(where d.publishedAt is not null and not d.paid) unpaid
      from visible v left join deals d on d.inn=v.inn
      group by v.inn,v.email`
    : `select inn,email,name,manager,submittedAt updated,1 campaigns,publishedAt is not null sales,
        (publishedAt is not null and not paid) unpaid,id,title,status,submittedAt,publishedAt,signed,paid
       from deals
       where ${view === 'unpaid' ? 'publishedAt is not null and not paid and ' : ''}
        (:stage='' or case :stage when 'signed' then signed
          when 'sales' then publishedAt is not null when 'paid' then paid and publishedAt is not null end)`
  const source = reportSource + ', rows as (' + rows + `) select * from rows
    where :q='' or instr(cabinet_lower(name||' '||inn||' '||email${view === 'clients' ? '' : "||' '||title"}),:q)>0`
  const filter = {...scope,q:q.toLowerCase(),...(view !== 'clients' && {stage})}
  const total = Number(db.prepare('select count(*) n from (' + source + ')').get(filter)?.n)
  const result = db.prepare(source + ' order by updated desc,inn,email' + (view === 'clients' ? '' : ',id') +
    ' limit :limit offset :offset').all({...filter,limit:pageSize,offset:(page-1)*pageSize})
  const items = result.map(row => {
    const {inn,email,name,manager,campaigns,sales,unpaid,id,title,status,submittedAt,publishedAt,signed,paid} = row
    return {inn,email,name,manager,campaigns,sales,unpaid,
      ...(id && {campaign:{id,title,status,submittedAt,publishedAt,signed:!!signed,paid:!!paid}})} as SalesRow
  })
  return {role,referral,team,totals,items,total,pageSize}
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

type CampaignRow = Pick<SalesCampaignDetails,'inn'|'email'|'manager'|'branch'|'status'|'submittedAt'|'publishedAt'> & {
  data:string; erid:string; hasContract:number; signed:number; reviewed:number|null; paid:number
}

// Для карточки и каждого изображения проверяем текущее закрепление в одном запросе.
sales.get('/campaigns/:id/:asset?', c=>{
  const {role,email}=c.var.session
  if (role !== 'admin' && role !== 'lead' && role !== 'manager') return c.json(forbidden,403)
  const {id,asset}=c.req.param()
  const row=db.prepare(campaignSource + `
    select d.*,s.data,o.manager,coalesce(t.branch,'') branch from campaigns d
    join v4_submissions s using(id)
    left join sales_owners o on o.inn=d.inn left join sales_members t on t.email=o.manager
    where d.id=? and d.inn<>'' and (?=0 or o.manager=?)`).get(id,+(role==='manager'),email) as CampaignRow|undefined
  if (!row) return c.json({message:'Кампания не найдена.'},404)
  const data=JSON.parse(row.data) as IntakeData
  if (asset) {
    const file=asset==='offer-image'?data.offerImage:asset==='logo'?data.logoImage:null
    if (!file || !imageExtension(file.type)) return c.json({message:'Файл не найден.'},404)
    return c.body(Buffer.from(file.base64,'base64'),200,{
      'Content-Type':file.type,'Content-Security-Policy':"default-src 'none'; sandbox",
    })
  }
  const {business,offer,mvp,online,addresses,audience,audienceCity,triggers}=data
  const {inn,manager,branch,status,submittedAt,publishedAt,erid}=row
  const base='/api/mvp/sales/campaigns/'+encodeURIComponent(id)
  const card=campaignMarketCard({
    id,name:business.name,offer,category:business.category,website:business.website,online,addresses,
    partner:mvp,erid,image:data.offerImage?base+'/offer-image':'',logo:data.logoImage?base+'/logo':'',
  })
  const detail:SalesCampaignDetails={
    card:{...card,...campaignCardCopy(id,erid)},inn,email:row.email,manager,branch,status,submittedAt,publishedAt,
    signed:!!row.signed,hasContract:!!row.hasContract,paid:!!row.paid,reviewed:isModerationComplete({reviewed:!!row.reviewed,erid}),
    audience,city:audienceCity||business.city||'',wishes:triggers||'',mode:mvp?.mode,
    terms:mvp?.terms,redeemAt:mvp?.redeemAt,check:mvp?.check,fee:mvp?.fee,via:mvp?.via,
  }
  return c.json(detail)
})

sales.post('/', small, async c => {
  const body = await requestObject(c.req)
  if (!body) return c.json(invalid,400)
  const {email,role} = c.var.session
  if (role !== 'admin' && role !== 'lead' && role !== 'manager') return c.json(forbidden,403)
  const {manager='',branch='',view='clients',q='',page=1,client='',stage=''} = body
  if (typeof manager !== 'string' || typeof branch !== 'string' || typeof view !== 'string' ||
      typeof q !== 'string' || typeof client !== 'string' || typeof stage !== 'string' ||
      typeof page !== 'number' || !Number.isInteger(page)) return c.json(invalid,400)
  if (role === 'manager' && manager && manager !== email) return c.json(forbidden,403)
  if (!['clients','campaigns','unpaid'].includes(view) || q.length>100 || manager.length>254 ||
      (branch && !salesRegions.includes(branch)) || page<1 || page>1_000_000) return c.json(invalid,400)
  const clientKey = client.trim()
  const exactClient = /^\d{10}(?:\d{2})?$/.test(clientKey) ? clientKey : normalizeCampaignEmail(clientKey).toLowerCase()
  if ((client && !exactClient) || (stage && !['signed','sales','paid'].includes(stage))) return c.json(invalid,400)
  const scope = {manager:role==='manager' ? email : manager,branch,client:exactClient}
  return c.json(getReport(email,role,scope,view,q.trim(),page,stage))
})

// Обзор относится к своему филиалу, независимо от фильтров общей воронки.
const branchSource = campaignSource + `,
  companies as (
    select o.inn from sales_owners o join sales_members m on m.email=o.manager
    where m.branch=:branch and :branch<>''
  ),
  received as (
    select d.* from campaigns d join companies using(inn) where d.submittedAt between :start and :end
  )`

function branchWindow(branch:string, range:MarketRange):SalesBranchOverview['current'] {
  const {startAt:start,endAt:end,step} = range
  const series = Array.from({length:branch ? Math.floor((end-start)/step)+1 : 0},
    ()=>({companies:0,campaigns:0,sales:0,paid:0}))
  if (branch) {
    const rows = db.prepare(branchSource + `
      select cast((at_ms-:start)/:step as integer) slot, sum(company) companies, sum(campaign) campaigns,
        sum(published) sales, sum(paid) paid from (
        select a.first_at at_ms,1 company,0 campaign,0 published,0 paid
          from companies join sales_company_arrivals a using(inn) where a.first_at between :start and :end and a.first_at>0
        union all
        select submittedAt,0,1,publishedAt is not null,paid and publishedAt is not null from received
      ) group by slot`).all({branch,start,end,step}) as (typeof series[number] & {slot:number})[]
    for (const {slot,...counts} of rows) series[slot]=counts
  }
  return {...range,series}
}

sales.get('/overview', c => {
  const {email,role} = c.var.session
  if (role!=='lead') return c.json(forbidden,403)
  const now=Date.now()
  const period=marketPeriod(new URL(c.req.url).searchParams,now)
  if (!period) return c.json({message:'Выберите период до 90 дней.'},400)
  const branch=String(db.prepare('select branch from sales_members where email=?').get(email)?.branch ?? '')
  const {startAt:start,endAt:end}=period.current
  const recent=branch ? db.prepare(branchSource + `
    select r.id,r.submittedAt,r.name,coalesce(json_extract(s.data,'$.offer.promo'),'') code
    from received r join v4_submissions s using(id) order by r.submittedAt desc,r.id desc limit 5`)
    .all({branch,start,end}) as SalesBranchOverview['recent'] : []
  const overview:SalesBranchOverview = {
    branch,today:moscowDay(now),recent,current:branchWindow(branch,period.current),
    ...(period.previous && {previous:branchWindow(branch,period.previous)}),
  }
  return c.json(overview)
})

sales.get('/team', c => {
  const {role} = c.var.session
  if (role !== 'admin' && role !== 'lead') return c.json(forbidden,403)
  return c.json(salesTeam(''))
})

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
