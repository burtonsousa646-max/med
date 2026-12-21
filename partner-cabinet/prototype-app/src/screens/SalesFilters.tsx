import { ArrowDown, ArrowDownUp, ArrowUp } from 'lucide-react'
import type { SalesColumns, SalesSort } from '../../shared/sales'

export const salesColumnLabels={branch:'Филиал',lead:'Руководитель'}
const fields=Object.keys(salesColumnLabels) as (keyof typeof salesColumnLabels)[]

export const salesSortOptions=fields.flatMap(field=>[
  <option key={field} value={field}>{salesColumnLabels[field]} · А–Я</option>,
  <option key={'-'+field} value={'-'+field}>{salesColumnLabels[field]} · Я–А</option>,
])

export function SalesHeaders({sort,onSort}:{
  sort:string;onSort:(next:SalesSort|'')=>void
}) {
  return fields.map(field=>{
    const asc=sort===field, desc=sort==='-'+field
    const Icon=asc ? ArrowUp : desc ? ArrowDown : ArrowDownUp
    return <th scope="col" key={field} aria-sort={asc?'ascending':desc?'descending':'none'}>
      <button className="staff-sort" type="button" title={desc?'Сбросить сортировку':asc?'По убыванию':'По возрастанию'}
        onClick={()=>{onSort(asc ? `-${field}` : desc ? '' : field)}}>{salesColumnLabels[field]}<Icon size={15} aria-hidden="true"/></button>
    </th>
  })
}

export function SalesCells({row}:{row:SalesColumns}) {
  return fields.map(field=>{
    const value=field==='lead' ? row.leads?.map(address=><div key={address}>{address}</div>) : row[field]
    return <td role="cell" className="crm-row-meta" data-sales={field} key={field}>
      <span className="staff-mobile-label">{salesColumnLabels[field]}</span>{value?.length ? value : '—'}
    </td>
  })
}
