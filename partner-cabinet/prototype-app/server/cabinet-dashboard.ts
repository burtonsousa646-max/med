import { createHash } from 'node:crypto'
import { db } from './db.ts'
import { campaignScope, salesColumns, salesDirectory, salesFields, salesJoins, salesMatch, salesOrder, type SalesFields } from './sales-scope.ts'
import { isSalesSort, type SalesColumns, type SalesSelection } from '../shared/sales.ts'
import { attentionProgress, campaignProgress, dashboardFilter, periodStart, dashboardPageSize, dayMs, moscowDay, type BoardCard, type DashboardGroup, type DashboardEvent, type DashboardRow, type DashboardList, type DashboardOverview } from '../shared/cabinet-dashboard.ts'

// Both intake paths use the verified submission owner.
const scope = (owner?: string) => owner === undefined ? 'from v4_submissions s' : 'from campaign_owners r join v4_submissions s using(id)'
const ownerWhere = (owner?: string) => owner === undefined ? '' : ' and r.email = :owner'
const fields = (key: string) => "coalesce(json_extract(s.data,'$." + key + "'),'')"
const channel = "case when json_extract(s.data,'$.online')=1 then 'online' when json_array_length(s.data,'$.addresses')>0 then 'places' else 'unspecified' end"
const statusJoins = ' join campaign_stage_state st on st.id=s.id left join market_publications p on p.submission_id=s.id'
const common = `s.id, s.submitted_at as submittedAt, ${fields('business.name')} as name, ${fields('offer.promo')} as code`
const ownerArgs = (owner?: string): Record<string,string> => owner === undefined ? {} : {owner}
db.function('cabinet_lower', {deterministic:true}, value => String(value ?? '').toLowerCase())

db.function('cabinet_progress', {deterministic:true}, (status, contractId, signedAt, signedCopyName, approved) =>
  campaignProgress({
    status: status as DashboardRow['status'],
    contract: contractId ? {signedAt: signedAt as number | null, signedCopyName: signedCopyName as string | null} : null,
    approved: !!approved,
  }))

db.function('cabinet_client_id',{deterministic:true}, email=>'client-'+createHash('sha256').update(String(email)).digest('hex'))
const partnerAccounts = `from mvp_accounts a left join partner_authorizations log on log.email=a.email
  where a.email not like '%@beeline.ru'
    and not exists (select 1 from v4_staff_members m where m.email=a.email)
    and a.email not in (select value from json_each(:excluded))`

export function cabinetOverview(owner?: string, excluded:readonly string[]=[], filters?:SalesSelection): DashboardOverview {
  const now = Date.now(), today = moscowDay(now)
  const sales=campaignScope(filters,excluded)
  const access={...ownerArgs(owner),...sales.args}
  const args = {...access, start:(today-365)*dayMs-10800000}
  const groups = db.prepare(`${sales.start} select cast((s.submitted_at+10800000)/86400000 as integer) as day,
    st.status as status, ${channel} as channel, sum(case when p.reviewed=1 and p.erid<>'' then 1 else 0 end) as verified, count(*) as count
    ${scope(owner)} ${statusJoins} where s.submitted_at >= :start ${ownerWhere(owner)}${sales.campaign} group by 1,2,3`)
    .all(args) as DashboardGroup[]
  const recent = db.prepare(`${sales.start} select ${common} ${scope(owner)} where 1=1 ${ownerWhere(owner)}${sales.campaign}
    order by s.submitted_at desc, s.id desc limit 5`).all(access) as DashboardEvent[]
  if (owner !== undefined) return {today,groups,recent}
  // UNION counts one visit per campaign and stage, including returns after a pause.
  const funnel = db.prepare(`with ${sales.beforeRows}cohort as (
      select s.id, cast((s.submitted_at+10800000)/86400000 as integer) day, st.status, json_extract(s.data,'$.offerAccepted') accepted
      from v4_submissions s join campaign_stage_state st on st.id=s.id
      where s.submitted_at >= :start${sales.campaign}
    ), visits(id,status) as (
      select id,status from cohort
      union select id,'contract' from cohort where accepted=1
      union select c.id,e.previous from cohort c join campaign_stage_events e on e.submission_id=c.id
      union select c.id,e.stage from cohort c join campaign_stage_events e on e.submission_id=c.id
      union select c.id,w.stage from cohort c join campaign_workflow w on w.id=c.id
      union select c.id,'published' from cohort c join market_publications p on p.submission_id=c.id where p.published_at is not null
      union select c.id,'published' from cohort c join market_withdrawals w on w.submission_id=c.id
    ) select c.day,v.status,count(*) count from cohort c join visits v using(id) where v.status<>'authorization' group by c.day,v.status
    union all select cast((k.created_at+10800000)/86400000 as integer) day,'contract',count(*)
      from campaign_contracts k where k.submission_id is null and k.created_at>=:start${sales.contract} group by day
    union all select cast((log.authorized_at+10800000)/86400000 as integer) day,'authorization',count(*)
      ${partnerAccounts} and log.authorized_at>=:start${sales.login} group by day`)
    .all({...args,excluded:JSON.stringify(excluded)}) as DashboardOverview['funnel']
  return {today, groups, funnel, recent}
}

// Факт публикации сохраняет пройденные этапы после паузы и архива.
const milestone = `case
    when st.status='published' or p.published_at is not null
      or exists (select 1 from market_withdrawals w where w.submission_id=s.id)
      or exists (select 1 from campaign_workflow w where w.id=s.id and w.stage='published')
      or exists (select 1 from campaign_stage_events e
        where e.submission_id=s.id and (e.previous='published' or e.stage='published'))
      then 'published'
    when coalesce(
      (select k.signed_at is not null from campaign_submission_contracts k
        where k.submission_id=s.id order by k.reused limit 1),
      json_extract(s.data,'$.offerAccepted')=1
    ) then case when p.reviewed=1 and p.erid<>'' then 'verified' else 'signed' end
    else 'received'
  end`

// Кампания могла сразу поступить на модерацию по действующему договору или оферте.
// История переходов сохраняет факт модерации после смены стадии.
const reachedReview = `st.status='review'
  or (json_extract(s.data,'$.offerAccepted')=1 and (k.id is null or k.signed_at<=s.submitted_at))
  or exists (select 1 from campaign_contract_reuses r where r.submission_id=s.id)
  or exists (select 1 from campaign_workflow w where w.id=s.id and w.stage in ('review','authorization'))
  or exists (select 1 from campaign_stage_events e where e.submission_id=s.id and 'review' in (e.previous,e.stage))`

function cabinetRows(owner?:string, includeMilestone=false) {
  const campaignMilestone = includeMilestone ? `, ${milestone} as milestone,
    copy.contract_id is not null or first_upload.uploaded_at is not null as hasSignedCopy,
    first_upload.uploaded_at as firstUploadAt, k.signed_at as confirmedAt,
    (${reachedReview}) as reachedReview` : ''
  const firstUploadJoin = includeMilestone
    ? 'left join campaign_contract_first_uploads first_upload on first_upload.contract_id=k.id and first_upload.version=k.version' : ''
  const otherMilestone = includeMilestone ? ', null as milestone, null, null, null, null' : ''
  const campaigns = `select ${common}, st.version, st.status, ${channel} as channel, ${fields('offer.title')} as title,
    ${fields('business.inn')} as inn, ${fields('email')} as email, ${fields('business.city')} as city,
    ${fields('contactName')} as contactName, ${fields('business.phone')} as phone, 'campaign' as kind,
    cabinet_progress(st.status, k.id, k.signed_at, copy.name, p.reviewed=1 and p.erid<>'') as progress${campaignMilestone}
    ${scope(owner)} ${statusJoins}
    left join campaign_contracts k on k.submission_id=s.id
    left join campaign_contract_signed_copies copy on copy.contract_id=k.id and copy.version=k.version
    ${firstUploadJoin}
    where 1=1 ${ownerWhere(owner)}`
  const contracts=` union all select k.id,k.created_at,k.company,'',k.version,'contract','unspecified','Договор на размещение',
    k.inn,k.email,'','','','contract','contract'${otherMilestone} from campaign_contracts k where k.submission_id is null ${owner===undefined?'':'and k.email=:owner'}`
  if (owner !== undefined) return campaigns+contracts
  return campaigns + contracts + ` union all select cabinet_client_id(a.email),coalesce(log.authorized_at,0),
    coalesce(nullif(json_extract(a.profile,'$.company'),''),a.email),'',0,'authorization','unspecified','Клиент до запуска',
    coalesce(json_extract(a.profile,'$.inn'),''),a.email,'','','','client','authorization'${otherMilestone}
    ${partnerAccounts} and not exists (select 1 from campaign_contracts k where k.email=a.email) and a.email not in (select email from campaign_owners where email is not null)`
}

export function campaignBoard(excluded:readonly string[],filters?:SalesSelection):BoardCard[] {
  const sales=campaignScope(filters,excluded)
  type Row = Omit<BoardCard, 'channel' | 'milestone' | 'intake' | 'unpaid'> & {
    channel: NonNullable<BoardCard['channel']>
    milestone: NonNullable<BoardCard['milestone']> | null
    payment: number | null
    hasSignedCopy: number | null
    reachedReview: number | null
    firstUploadAt: number | null
    confirmedAt: number | null
  }
  const rows = db.prepare(`${sales.start} select id,kind,name,title,code,inn,email,status,version,submittedAt,progress,channel,milestone,
    hasSignedCopy,reachedReview,firstUploadAt,confirmedAt,
    (select paid from market_publications where submission_id=cards.id) payment
    from (${cabinetRows(undefined, true)}) cards where 1=1${sales.card} order by submittedAt desc,id desc`)
    .all({excluded:JSON.stringify(excluded),...sales.args}) as Row[]
  return rows.map(({channel,milestone,hasSignedCopy,reachedReview,firstUploadAt,confirmedAt,payment,...card})=>milestone===null ? card : {
    ...card,channel,milestone,unpaid:milestone==='published' && !payment,
    intake:{hasSignedCopy:!!hasSignedCopy,reachedReview:!!reachedReview,firstUploadAt,confirmedAt},
  })
}

export function cabinetList(params: URLSearchParams, owner?: string, excluded:readonly string[]=[], adminFilters?:SalesSelection): DashboardList {
  const admin = owner===undefined && !!adminFilters
  const filter = dashboardFilter(params,admin)
  const source = `with ${admin ? salesDirectory+', ' : ''}rows as (${cabinetRows(owner)})`
  const attention = filter.status === 'attention'
  const byStatus = attention ? "kind='campaign' and progress in (select value from json_each(:attention))"
    : owner === undefined ? "(:status='' or status=:status or progress=:status)" : "(:status='' or progress=:status)"
  const scope = `from rows c ${admin ? salesJoins(true) : ''}
    where (:start=0 or (kind='campaign' and submittedAt between :start and :now)) and (${byStatus})
    and (:q='' or instr(cabinet_lower(name||' '||code||' '||title||' '||c.inn||' '||c.email||' '||contactName||' '||phone),:q)>0)
    ${admin ? 'and '+salesMatch : ''}`
  const args = {...ownerArgs(owner), ...(admin && adminFilters), ...(owner===undefined && {excluded:JSON.stringify(excluded)}), start:filter.days?periodStart(filter.days):0, now:Date.now(), q:filter.q,
    ...(attention ? {attention:JSON.stringify(attentionProgress(owner === undefined))} : {status:filter.status})}
  const {total} = db.prepare(`${source} select count(*) total ${scope}`).get(args) as {total:number}
  const page = Math.min(filter.page, Math.max(1,Math.ceil(total/dashboardPageSize)))
  const order = isSalesSort(filter.sort) ? salesOrder(filter.sort)+'submittedAt desc'
    : {newest:'submittedAt desc',oldest:'submittedAt asc',name:'cabinet_lower(name) asc, submittedAt desc'}[filter.sort]
  type ListRow=Omit<DashboardRow,keyof SalesColumns>
  const rows = db.prepare(`${source} select c.*,${admin ? salesFields+',' : ''}case when c.status='published' then
    (select public_id from market_publications p where p.submission_id=c.id and p.published_at is not null) end publicId
    ${scope} order by ${order}, id desc limit :size offset :offset`)
    .all({...args,size:dashboardPageSize,offset:(page-1)*dashboardPageSize}) as ListRow[]
  const items = admin ? (rows as (ListRow & SalesFields)[]).map(row=>({...row,...salesColumns(row)})) : rows
  return {items,total,page}
}
