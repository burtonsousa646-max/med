import type { SalesSelection } from '../shared/sales.ts'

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
