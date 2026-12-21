import type { SalesColumns, SalesSelection, SalesSort } from '../shared/sales.ts'

// Доступ к модерации имеет приоритет над сохранённой ролью продаж.
const salesMembers = `members as (
  select email,branch,role from sales_members where email not in
    (select email from v4_staff_members union all select value from json_each(:excluded))
)`

export const salesMatch = `(:branch='' or m.branch=:branch) and (:manager='' or m.email=:manager)
  and (:lead='' or m.branch=(select branch from members where role='lead' and email=:lead and branch<>''))`

// Одна строка на филиал, даже если у него несколько руководителей.
export const salesDirectory=`${salesMembers}, leaders as (
  select branch,group_concat(email,char(10) order by email) leads from members where role='lead' and branch<>'' group by branch
)`

export function salesJoins(includeClients=false) {
  const owner=includeClients ? `case when c.kind='client' and c.inn='' then
    (select manager from sales_referrals where email=c.email) else o.manager end` : 'o.manager'
  return `left join sales_owners o on o.inn=c.inn
    left join members m on m.email=${owner}
    left join leaders l on l.branch=m.branch`
}

export const salesFields='m.branch,l.leads,m.email as manager'
export type SalesFields={branch:string|null;leads:string|null;manager:string|null}
export function salesColumns(row:SalesFields):Required<SalesColumns> {
  return {branch:row.branch ?? '',leads:row.leads?.split('\n') ?? [],manager:row.manager ?? ''}
}

export function salesOrder(sort:SalesSort) {
  const field=sort.endsWith('branch') ? "nullif(m.branch,'')" : sort.endsWith('manager') ? 'm.email' : 'l.leads'
  const direction=sort.startsWith('-') ? 'desc' : 'asc'
  return `${field} is null,market_fold(${field}) ${direction},`
}

export function campaignScope(filters:SalesSelection|undefined, excluded:readonly string[]) {
  const active=filters && (filters.branch || filters.lead || filters.manager)
  const args:Record<string,string>=active ? {...filters,excluded:JSON.stringify(excluded)} : {}
  const prefix=active ? `${salesMembers},
    managers as (select m.email from members m where ${salesMatch}),
    companies as (select inn from sales_owners where manager in managers),
    referrals as (select email from sales_referrals where manager in managers)` : ''
  return {
    args,
    start:prefix ? 'with '+prefix : '',
    beforeRows:prefix ? prefix+', ' : '',
    campaign:active ? " and json_extract(s.data,'$.business.inn') in companies" : '',
    contract:active ? ' and k.inn in companies' : '',
    login:active ? ' and a.email in referrals' : '',
    // Только до заполнения реквизитов ответственного определяем по почте клиента.
    card:active ? " and (inn in companies or (kind='client' and inn='' and email in referrals))" : '',
  }
}
