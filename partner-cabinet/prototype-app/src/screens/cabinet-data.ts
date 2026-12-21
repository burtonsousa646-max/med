import { hashKey, useQuery } from '@tanstack/react-query'
import { mvpRequest, useMvpSession } from './MvpSession'
import { staffRequest } from './staff-request'
import type { DashboardOverview, DashboardList, DashboardRow } from '../../shared/cabinet-dashboard'
import type { SalesSelection } from '../../shared/sales'

export function useCabinetData<T extends DashboardOverview | DashboardList>(path: string, enabled = true, sales?:SalesSelection) {
  const session = useMvpSession()
  // Search terms may contain partner contact details. Keep them in the request body.
  const [endpoint, search] = path.split('?')
  const filters=session.role==='admin' ? sales : undefined
  const {sort,...criteria}=Object.fromEntries(new URLSearchParams(search))
  const body = search ? {...criteria,sort,...filters} : filters
  const key=[session.role ? 'v4-staff' : 'mvp-campaigns', session.email, 'dashboard', session.role, endpoint, criteria, filters]
  return useQuery<T>({
    queryKey:[...key,sort],
    // При смене только порядка строк оставляем заголовки таблицы и фокус на месте.
    placeholderData:(data,last)=>sort && last && hashKey(last.queryKey.slice(0,-1))===hashKey(key) ? data : undefined,
    queryFn:({signal}) => session.role ? staffRequest<T>(endpoint,{signal,body}) : mvpRequest<T>(endpoint,body,session.email,signal),
    enabled, retry:false, gcTime:0, staleTime:15_000, refetchInterval:30_000,
  })
}

export function partnerRowTitle(row:DashboardRow) {
  return row.kind==='campaign' ? row.title.trim() || 'Скидка по промокоду' : row.name
}

export function campaignRowPath(row:{id:string;kind:string},staff:boolean) {
  const id=encodeURIComponent(row.id)
  if (row.kind==='contract') return staff?'/app/staff/contract/'+id:'/app/campaigns/new?draft='+id+'&step=contract'
  return (staff?'/app/staff/':'/app/campaigns/')+id
}
