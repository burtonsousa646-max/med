// SQLite тестового сервера. Каждый посетитель — своя строка в companies, остальное ссылается на неё.
// Кампании и реквизиты лежат JSON-ом: модель данных описана в api/openapi.yaml, здесь — только хранение.
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import type { components } from '../src/api.gen.ts'
import { CO, DEFAULT_TERMS, POINTS, SEGMENTS, type CampaignRow, type OfferType, type Segment } from './domain.ts'

type S = components['schemas']
type CompanyData = Omit<S['Company'], 'points' | 'members'>

export const db = new DatabaseSync(process.env.DB_PATH ?? new URL('demo.sqlite', import.meta.url).pathname)
db.exec(`
  pragma busy_timeout = 3000;
  pragma journal_mode = wal;
  pragma foreign_keys = on;
  create table if not exists v4_drafts (
    id text primary key, revision integer not null, data text not null, updated_at integer not null
  );
  create table if not exists v4_partner_registry (
    inn text primary key, checked_at integer not null, data text not null
  );
  create table if not exists v4_submissions (
    id text primary key, draft_id text not null, digest text not null, data text not null, submitted_at integer not null,
    mail_next_at integer not null, mail_attempts integer not null default 0, mail_sent_at integer,
    unique (draft_id, digest)
  );
  create index if not exists v4_submissions_recent on v4_submissions (submitted_at);
  create index if not exists v4_submissions_partner_print on v4_submissions (lower(json_extract(data, '$.email')), json_extract(data, '$.business.inn'), submitted_at desc, id desc);
  create index if not exists v4_submissions_pending on v4_submissions (mail_next_at) where mail_sent_at is null;
  create table if not exists v6_special_project_requests (
    id text primary key, company text not null, email text not null, brief text not null,
    consent_at integer not null, mail_next_at integer not null, mail_attempts integer not null default 0,
    mail_sent_at integer
  );
  create index if not exists v6_special_projects_recent on v6_special_project_requests (consent_at);
  create index if not exists v6_special_projects_pending on v6_special_project_requests (mail_next_at) where mail_sent_at is null;
  create table if not exists mvp_accounts (email text primary key, profile text);
  create table if not exists partner_companies (
    email text not null references mvp_accounts(email) on delete cascade,
    inn text not null, profile text not null, updated_at integer not null,
    primary key(email,inn)
  );
  insert or ignore into partner_companies
    select email,json_extract(profile,'$.inn'),profile,0 from mvp_accounts where profile is not null;
  create table if not exists partner_authorizations (
    email text primary key references mvp_accounts(email) on delete cascade, authorized_at integer not null
  );
  create table if not exists mvp_sessions (
    token_hash text primary key, email text not null references mvp_accounts, expires_at integer not null
  );
  create table if not exists mvp_receipts (
    id text primary key references v4_submissions on delete cascade, email text not null references mvp_accounts
  );
  create index if not exists mvp_receipts_owner on mvp_receipts(email);
  create table if not exists partner_campaign_drafts (
    id text primary key, email text not null references mvp_accounts(email) on delete cascade,
    inn text, data text not null, version integer not null, updated_at integer not null
  );
  create index if not exists partner_draft_owner on partner_campaign_drafts(email, updated_at desc);
  create table if not exists contract_operator (
    id integer primary key check (id=1), details text not null, version integer not null, updated_at integer not null
  );
  create table if not exists contract_operator_events (
    version integer primary key, employee text not null, updated_at integer not null
  );
  create table if not exists campaign_contracts (
    id text primary key, email text not null references mvp_accounts(email), inn text not null, company text not null,
    created_at integer not null, signed_at integer, submission_id text unique references v4_submissions(id),
    details text not null default '{}', document blob, attachment_name text, version integer not null default 1,
    signed_by text, sent_at integer, mailing_at integer,
    partner_is_rights_holder integer not null default 0 check (partner_is_rights_holder in (0,1))
  );
  create index if not exists campaign_contract_owner on campaign_contracts(email,inn,created_at desc);
  insert or ignore into partner_companies
    select email,inn,json_object('inn',inn,'company',substr(company,1,80),'addr',substr(coalesce(json_extract(details,'$.legalAddress'),''),1,200)),created_at
    from campaign_contracts order by created_at desc,rowid desc;
  create table if not exists campaign_contract_signed_copies (
    contract_id text primary key references campaign_contracts(id) on delete cascade,
    version integer not null, name text not null, type text not null, document blob not null, uploaded_at integer not null
  );
  create table if not exists campaign_contract_first_uploads (
    contract_id text not null references campaign_contracts(id) on delete cascade,
    version integer not null, uploaded_at integer not null,
    primary key(contract_id,version)
  );
  -- uploaded_at в текущем файле меняется при замене. Исторические даты первой загрузки неизвестны.
  create trigger if not exists campaign_contract_first_upload after insert on campaign_contract_signed_copies
  begin
    insert into campaign_contract_first_uploads values (new.contract_id,new.version,new.uploaded_at)
    on conflict(contract_id,version) do nothing;
  end;
  create table if not exists campaign_contract_reuse_permissions (
    contract_id text primary key references campaign_contracts(id) on delete cascade, contract_version integer not null
  );
  create table if not exists campaign_contract_reuses (
    submission_id text primary key references v4_submissions(id) on delete cascade,
    contract_id text not null references campaign_contracts(id), contract_version integer not null
  );
  create view if not exists campaign_submission_contracts as
    select c.submission_id, c.id, c.signed_at, c.company, 0 reused from campaign_contracts c where c.submission_id is not null
    union all
    select r.submission_id, c.id, case when c.version=r.contract_version then c.signed_at end, c.company, 1
    from campaign_contract_reuses r join campaign_contracts c on c.id=r.contract_id;
  create table if not exists campaign_workflow (
    id text primary key references v4_submissions on delete cascade, stage text not null
  );
  create view if not exists campaign_owners as
    select s.id, coalesce(r.email,lower(json_extract(s.data,'$.email'))) email from v4_submissions s left join mvp_receipts r using(id);
  create table if not exists campaign_stage_events (
    event_id integer primary key, submission_id text not null references v4_submissions(id) on delete cascade,
    version integer not null, previous text not null, stage text not null, employee text not null, recipient text,
    title text not null, created_at integer not null, next_at integer not null, attempts integer not null default 0,
    sent_at integer, read_at integer, unique(submission_id,version)
  );
  create index if not exists campaign_event_mail on campaign_stage_events(next_at,event_id) where sent_at is null and recipient is not null;
  create index if not exists campaign_event_recipient on campaign_stage_events(recipient,event_id desc);
  create table if not exists v4_email_codes (
    id integer primary key, draft_id text not null, email text not null, code_hash text not null,
    sent_at integer not null, attempts integer not null default 0, accepted_digest text
  );
  create table if not exists v4_staff_codes (
    email text primary key, code_hash text not null, sent_at integer not null, attempts integer not null default 0,
    window_start integer not null, sent_count integer not null
  );
  create table if not exists v4_staff_members (
    email text primary key, added_at integer not null, added_by text not null
  );
  create table if not exists v4_staff_sessions (
    token_hash text primary key, email text not null, expires_at integer not null
  );
  create table if not exists v4_mail_parts (
    submission_id text not null references v4_submissions on delete cascade,
    part integer not null,
    primary key (submission_id, part)
  );
  create table if not exists companies (id text primary key, session text not null, data text not null, seen integer not null);
  create table if not exists points (id integer primary key, company_id text not null references companies on delete cascade, addr text not null, x real not null, y real not null, active integer not null default 1);
  create table if not exists members (id integer primary key, company_id text not null references companies on delete cascade, name text not null, email text, role text not null, title text not null);
  create table if not exists campaigns (id integer primary key, company_id text not null references companies on delete cascade, data text not null);
  create table if not exists operations (id integer primary key, company_id text not null references companies on delete cascade, title text not null, amount integer not null, created text not null);
  create table if not exists requests (id integer primary key, company_id text not null references companies on delete cascade, data text not null, created text not null);
  create index if not exists campaigns_company on campaigns (company_id);
  create table if not exists tracking (company_id text primary key references companies on delete cascade, key text not null unique, events integer not null default 0, last_event_at text);
  create table if not exists conversions (
    id integer primary key, company_id text not null references companies on delete cascade, campaign_id integer not null,
    click_id text not null, order_id text, kind text not null, amount real, status text not null, source text not null, note text,
    dispute_until text, created text not null, unique (company_id, order_id)
  );
`)

const contractTableColumns = db.prepare('pragma table_info(campaign_contracts)')
if (!contractTableColumns.all().some(column => column.name === 'partner_is_rights_holder')) {
  db.exec('begin immediate')
  try {
    if (!contractTableColumns.all().some(column => column.name === 'partner_is_rights_holder')) {
      db.exec('alter table campaign_contracts add column partner_is_rights_holder integer not null default 0 check (partner_is_rights_holder in (0,1))')
    }
    db.exec('commit')
  } catch (error) {
    db.exec('rollback')
    throw error
  }
}

const now = () => new Date().toISOString()

/* ───────── компания и сессия ───────── */
export function createCompany() {
  // ponytail: чистим заброшенные копии при создании новой; отдельный крон, если посетителей станет много
  db.prepare('delete from companies where seen < ?').run(Date.now() - 30 * 864e5)
  const id = randomUUID()
  const data: CompanyData = {
    name: CO.name, brand: CO.brand, inn: CO.inn, kpp: CO.kpp, ogrn: CO.ogrn, bank: CO.bank, acc: CO.acc, site: CO.site, phone: CO.phone,
    signer: CO.signer, signerShort: CO.signerShort, signerRole: CO.role, employee: CO.employee, segment: 'small',
    consents: { company: true, signer: true, profile: false }, notify: { sms: true, mail: true, tg: false }, edo: null, autoTopup: false, offerAcceptedAt: null,
  }
  const session: S['Session'] = { provider: null, role: 'boss', clock: 'h48' }
  db.prepare('insert into companies values (?, ?, ?, ?)').run(id, JSON.stringify(session), JSON.stringify(data), Date.now())
  for (const p of POINTS) db.prepare('insert into points (company_id, addr, x, y) values (?, ?, ?, ?)').run(id, p.addr, p.x, p.y)
  db.prepare('insert into members (company_id, name, role, title) values (?, ?, ?, ?)').run(id, CO.signer, 'owner', `${CO.role} · подписант, принимает оферту`)
  db.prepare('insert into members (company_id, name, role, title) values (?, ?, ?, ?)').run(id, CO.employee, 'staff', 'маркетолог · кампании и статистика')
  const draft = newCampaign(id, 'click')
  saveCampaign(id, { ...draft, goal: 'rivals', budget: 5000 })
  return id
}

export const companyExists = (id: string) => !!db.prepare('select 1 from companies where id = ?').get(id)
export const touch = (id: string) => db.prepare('update companies set seen = ? where id = ?').run(Date.now(), id)
export const deleteCompany = (id: string) => db.prepare('delete from companies where id = ?').run(id)

export const getSession = (id: string) => JSON.parse((db.prepare('select session from companies where id = ?').get(id) as { session: string }).session) as S['Session']
export function setSession(id: string, patch: Partial<S['Session']>) {
  db.prepare('update companies set session = ? where id = ?').run(JSON.stringify({ ...getSession(id), ...patch }), id)
  return getSession(id)
}

const getData = (id: string) => JSON.parse((db.prepare('select data from companies where id = ?').get(id) as { data: string }).data) as CompanyData
export function patchCompany(id: string, patch: Partial<CompanyData>) {
  db.prepare('update companies set data = ? where id = ?').run(JSON.stringify({ ...getData(id), ...patch }), id)
}

export function getCompany(id: string): S['Company'] {
  const points = (db.prepare('select id, addr, x, y, active from points where company_id = ? order by id').all(id) as (Omit<S['Point'], 'active'> & { active: number })[]).map(p => ({ ...p, active: !!p.active }))
  const members = db.prepare('select id, name, email, role, title from members where company_id = ? order by id').all(id) as unknown as S['Member'][]
  return { ...getData(id), points, members }
}
export const activePoints = (id: string) => (db.prepare('select count(*) n from points where company_id = ? and active = 1').get(id) as { n: number }).n

export function addPoint(id: string, addr: string, slot: { x: number; y: number }) {
  db.prepare('insert into points (company_id, addr, x, y) values (?, ?, ?, ?)').run(id, addr, slot.x, slot.y)
}
export const pointCount = (id: string) => (db.prepare('select count(*) n from points where company_id = ?').get(id) as { n: number }).n
export const setPointActive = (id: string, pointId: number, active: boolean) =>
  db.prepare('update points set active = ? where company_id = ? and id = ?').run(active ? 1 : 0, id, pointId).changes > 0
export const addMember = (id: string, email: string) =>
  db.prepare('insert into members (company_id, name, email, role, title) values (?, ?, ?, ?, ?)').run(id, email, email, 'accountant', 'бухгалтер · документы и баланс')

/* ───────── кампании ───────── */
const MODE: Record<Segment, S['Mode']> = { small: 'auto', medium: 'manual', large: 'plan' }
export function newCampaign(companyId: string, type: OfferType): CampaignRow {
  const segment = getData(companyId).segment
  const row: Omit<CampaignRow, 'id'> = {
    type, status: 'draft', mode: MODE[segment in SEGMENTS ? segment : 'small'], goal: 'near', adText: null, img: 0,
    terms: { ...DEFAULT_TERMS[type] }, audience: { live: 'any', work: 'any', rival: 'and' },
    places: { showcase: true, main: true, paid: true, rest: false, shop: false, push: false, tv: false }, wideCard: false,
    budget: 10000, amount: null, payMethod: 'sbp', tips: [], approvalToken: null, approved: false, createdAt: now(), submittedAt: null,
    landingUrl: `https://${CO.site}`,
  }
  const { lastInsertRowid } = db.prepare('insert into campaigns (company_id, data) values (?, ?)').run(companyId, JSON.stringify(row))
  return { ...row, id: Number(lastInsertRowid) }
}

export function listCampaigns(companyId: string) {
  return (db.prepare('select id, data from campaigns where company_id = ? order by id desc').all(companyId) as { id: number; data: string }[])
    .map(r => ({ ...JSON.parse(r.data) as Omit<CampaignRow, 'id'>, id: r.id }))
}
export function getCampaign(companyId: string, id: number) {
  const r = db.prepare('select data from campaigns where company_id = ? and id = ?').get(companyId, id) as { data: string } | undefined
  return r ? { ...JSON.parse(r.data) as Omit<CampaignRow, 'id'>, id } : null
}
export function saveCampaign(companyId: string, c: CampaignRow) {
  const { id, ...data } = c
  db.prepare('update campaigns set data = ? where company_id = ? and id = ?').run(JSON.stringify(data), companyId, id)
  return c
}
export function byToken(token: string) {
  const r = db.prepare("select id, company_id, data from campaigns where json_extract(data, '$.approvalToken') = ?").get(token) as { id: number; company_id: string; data: string } | undefined
  return r ? { companyId: r.company_id, c: { ...JSON.parse(r.data) as Omit<CampaignRow, 'id'>, id: r.id } } : null
}

/* ───────── деньги и заявки ───────── */
export const addOperation = (companyId: string, title: string, amount: number) =>
  db.prepare('insert into operations (company_id, title, amount, created) values (?, ?, ?, ?)').run(companyId, title, Math.round(amount), now())
export const listOperations = (companyId: string) =>
  db.prepare('select title, amount, created from operations where company_id = ? order by id desc').all(companyId) as { title: string; amount: number; created: string }[]
export const addRequest = (companyId: string, data: object) =>
  Number(db.prepare('insert into requests (company_id, data, created) values (?, ?, ?)').run(companyId, JSON.stringify(data), now()).lastInsertRowid)

/* ───────── отслеживание ───────── */
type TrackingRow = { key: string; events: number; last_event_at: string | null }
export function tracking(companyId: string) {
  db.prepare('insert or ignore into tracking (company_id, key) values (?, ?)').run(companyId, randomUUID().replaceAll('-', ''))
  return db.prepare('select key, events, last_event_at from tracking where company_id = ?').get(companyId) as TrackingRow
}
export const companyByKey = (key: string) => (db.prepare('select company_id from tracking where key = ?').get(key) as { company_id: string } | undefined)?.company_id
export const trackingEvent = (companyId: string, n = 1) =>
  db.prepare('update tracking set events = events + ?, last_event_at = ? where company_id = ?').run(n, now(), companyId)

export type ConversionRow = Omit<S['Conversion'], 'campaignName'>
const CONV = 'select id, campaign_id campaignId, click_id clickId, order_id orderId, kind, amount, status, source, note, dispute_until disputeUntil, created createdAt from conversions'
export function addConversion(companyId: string, c: Omit<ConversionRow, 'id' | 'createdAt'>) {
  const { lastInsertRowid } = db.prepare('insert into conversions (company_id, campaign_id, click_id, order_id, kind, amount, status, source, note, dispute_until, created) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(companyId, c.campaignId, c.clickId, c.orderId, c.kind, c.amount, c.status, c.source, c.note, c.disputeUntil, now())
  return requiredConversion(companyId, Number(lastInsertRowid))
}
export const partnerEventAt = (companyId: string, campaignId: number) =>
  (db.prepare("select max(created) at from conversions where company_id = ? and campaign_id = ? and source in ('postback', 'csv')").get(companyId, campaignId) as { at: string | null }).at
export const getConversion = (companyId: string, id: number) => db.prepare(`${CONV} where company_id = ? and id = ?`).get(companyId, id) as unknown as ConversionRow | undefined
/** Читает конверсию сразу после её сохранения. */
function requiredConversion(companyId: string, id: number) {
  const row = getConversion(companyId, id)
  if (!row) throw new Error('Конверсия отсутствует после сохранения.')
  return row
}

export const conversionByOrder = (companyId: string, orderId: string) => db.prepare(`${CONV} where company_id = ? and order_id = ?`).get(companyId, orderId) as unknown as ConversionRow | undefined
export function setConversion(companyId: string, id: number, status: string, note: string | null) {
  db.prepare('update conversions set status = ?, note = coalesce(?, note) where company_id = ? and id = ?').run(status, note, companyId, id)
  return requiredConversion(companyId, id)
}
// Срок на спор вышел — заявка или заказ засчитываются сами
export function listConversions(companyId: string, campaignId?: number) {
  db.prepare("update conversions set status = 'approved' where company_id = ? and status = 'pending' and dispute_until < ?").run(companyId, now())
  const rows = campaignId ? db.prepare(`${CONV} where company_id = ? and campaign_id = ? order by id desc`).all(companyId, campaignId) : db.prepare(`${CONV} where company_id = ? order by id desc`).all(companyId)
  return rows as unknown as ConversionRow[]
}
