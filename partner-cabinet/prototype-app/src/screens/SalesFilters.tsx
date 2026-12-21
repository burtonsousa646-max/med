import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowDownUp, ArrowUp } from 'lucide-react'
import type { SalesColumns, SalesMember, SalesSelection, SalesSort } from '../../shared/sales'
import { Select } from '../ui'
import { mvpRequest } from './MvpSession'

export const salesColumnLabels={branch:'Филиал',lead:'Руководитель',manager:'Менеджер'}
const fields=Object.keys(salesColumnLabels) as (keyof SalesSelection)[]
type Visibility=Record<keyof SalesSelection,boolean>

export const salesSortOptions=fields.flatMap(field=>[
  <option key={field} value={field}>{salesColumnLabels[field]} · А–Я</option>,
  <option key={'-'+field} value={'-'+field}>{salesColumnLabels[field]} · Я–А</option>,
])

export function SalesHeaders({sort,onSort,visible}:{
  sort:string;onSort:(next:SalesSort|'')=>void;visible?:Visibility
}) {
  return fields.map(field=>{
    if(visible && !visible[field])return null
    const asc=sort===field, desc=sort==='-'+field
    const Icon=asc ? ArrowUp : desc ? ArrowDown : ArrowDownUp
    return <th scope="col" key={field} aria-sort={asc?'ascending':desc?'descending':'none'}>
      <button className="staff-sort" type="button" title={desc?'Сбросить сортировку':asc?'По убыванию':'По возрастанию'}
        onClick={()=>{onSort(asc ? `-${field}` : desc ? '' : field)}}>{salesColumnLabels[field]}<Icon size={15} aria-hidden="true"/></button>
    </th>
  })
}

export function SalesCells({row,visible}:{row:SalesColumns;visible?:Visibility}) {
  return fields.map(field=>{
    if(visible && !visible[field])return null
    const value=field==='lead' ? row.leads?.map(address=><div key={address}>{address}</div>) : row[field]
    return <td role="cell" className="crm-row-meta" data-sales={field} key={field}>
      <span className="staff-mobile-label">{salesColumnLabels[field]}</span>{value?.length ? value : '—'}
    </td>
  })
}

export function SalesFilters({email,filters,update,selectClassName}:{
  email:string;filters:SalesSelection;update:(next:Partial<SalesSelection>)=>void;selectClassName?:string
}) {
  const team=useQuery({queryKey:['sales',email,'staff-filters'],
    queryFn:({signal})=>mvpRequest<SalesMember[]>('/sales/team',undefined,email,signal),
    gcTime:0,retry:false,refetchInterval:30_000})
  const members=team.data ?? []
  const {branch,lead,manager}=filters
  const branches=[...new Set(members.map(m=>m.branch).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'))
  const branchOf=(address:string)=>members.find(m=>m.email===address)?.branch
  const leads=members.filter(m=>m.role==='lead' && m.branch && (!branch || m.branch===branch))
  const region=branch || branchOf(lead)
  const managers=members.filter(m=>m.role==='manager' && (!region || m.branch===region))
  function field(label:string,all:string,value:string,values:string[],choose:(next:string)=>void) {
    return <label className="bl-field"><span>{label}</span>
      <Select className={selectClassName} aria-label={label} value={value} disabled={team.isPending} onChange={e=>{choose(e.target.value)}}>
        <option value="">{all}</option>
        {value && !values.includes(value) && <option disabled value={value}>{value}</option>}
        {values.map(item=><option key={item} value={item}>{item}</option>)}
      </Select></label>
  }
  return <>
    {field('Филиал','Все филиалы',branch,branches,next=>{update({branch:next,
      lead:!next || branchOf(lead)===next ? lead : '',manager:!next || branchOf(manager)===next ? manager : ''})})}
    {field('Руководитель','Все руководители',lead,leads.map(m=>m.email),next=>{
      update({lead:next,manager:!next || branchOf(manager)===branchOf(next) ? manager : ''})
    })}
    {field('Менеджер','Все менеджеры',manager,managers.map(m=>m.email),next=>{update({manager:next})})}
    {team.error && <div role="alert" className="bl-notice staff-retry">Не удалось загрузить список сотрудников.
      <button type="button" className="bl-btn bl-btn--s" onClick={()=>void team.refetch()}>Повторить</button></div>}
  </>
}
