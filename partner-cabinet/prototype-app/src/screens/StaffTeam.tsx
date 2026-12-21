import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus, Search } from 'lucide-react'
import { useNavigate } from 'react-router'
import type { SalesMember } from '../../shared/sales'
import { salesRegions } from '../../shared/sales-regions'
import type { V4StaffMember } from '../../shared/v4-staff'
import { analytics } from '../analytics'
import { queryClient } from '../api'
import { AccountCabinet, CabinetDialog } from './AccountCabinet'
import { LogoutButton, errorMessage, mvpRequest, sessionKey, useMvpSession } from './MvpSession'
import { EditField, useSalesUpdate } from './SalesEdit'
import { staffRequest } from './staff-request'

const roles = {manager:'Менеджер по продажам',lead:'Руководитель',admin:'Администратор',staff:'Модератор'}
const salesRoles = [{value:'manager',label:roles.manager},{value:'lead',label:roles.lead}]
const branches = [{value:'',label:'Без филиала'},...salesRegions.map(value=>({value,label:value}))]
const dateTime = new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Moscow'})

async function employees(email:string, admin:boolean, signal:AbortSignal) {
  const [sales,staff] = await Promise.all([
    mvpRequest<SalesMember[]>('/sales/team',undefined,email,signal),
    admin ? staffRequest<{members:V4StaffMember[]}>('/team',{signal}) : undefined,
  ])
  const members = new Map<string,SalesMember|V4StaffMember>()
  for (const member of sales) members.set(member.email,member)
  // Доступ к модерации имеет приоритет и при входе, и в списке сотрудников.
  for (const member of staff?.members ?? []) members.set(member.email,member)
  return [...members.values()]
}

function AddModerator({close,added}:{close:()=>void;added:(email:string)=>void}) {
  const [input,setInput] = useState('')
  const add = useMutation({
    mutationFn:()=>staffRequest<{member:V4StaffMember}>('/team',{body:{email:input.trim()}}),
    onSuccess:({member})=>{added(member.email)},
  })
  return <CabinetDialog title="Добавить модератора" variant="command" close={close}>
    <form className="staff-member-form" onSubmit={event=>{event.preventDefault();if (!add.isPending) add.mutate()}}>
      <label className="bl-field"><span className="bl-field__label">Рабочая почта</span>
        <input data-dialog-focus className="bl-input" type="email" name="employeeEmail" autoComplete="off" placeholder="name@company.ru"
          aria-describedby="staff-member-hint" maxLength={254} required disabled={add.isPending} value={input}
          onChange={event=>{setInput(event.target.value);add.reset()}}/>
      </label>
      <p className="crm-muted" id="staff-member-hint">Модератор сможет проверять и публиковать кампании, подтверждать оплату.</p>
      {add.isError && <p role="alert">{errorMessage(add.error)}</p>}
      <button className="bl-btn bl-btn--primary" disabled={add.isPending || !input.trim()}>{add.isPending?'Добавляем…':'Добавить'}</button>
    </form>
  </CabinetDialog>
}

export default function StaffTeam() {
  const {email,role} = useMvpSession()
  const admin = role==='admin'
  const nav = useNavigate()
  const [adding,setAdding] = useState(false)
  const [added,setAdded] = useState('')
  const [search,setSearch] = useState('')
  const team = useQuery({
    queryKey:['sales',email,role,'team'], retry:false, gcTime:0, refetchInterval:30_000,
    queryFn:({signal})=>employees(email,admin,signal),
  })
  const update = useSalesUpdate('team')
  useEffect(()=>{if (admin) analytics.view('/app/staff/team')},[admin])
  useEffect(()=>{
    if (team.error && 'status' in team.error && team.error.status===403) void queryClient.invalidateQueries({queryKey:sessionKey})
  },[team.error])
  function save(body:object) {
    setAdded('')
    update.mutate(body)
  }
  const term = search.trim().toLowerCase()
  const rows = team.data?.filter(member=>member.email.includes(term))
  return <AccountCabinet logout={<LogoutButton/>} onSalesSearch={admin?undefined:term=>void nav('/app/sales',{state:{cabinetSearch:term}})}>
    <div className="crm-page-heading">
      <div><h1>Сотрудники</h1>
        <p>{admin?'Менеджеры появляются в списке после первого входа с почтой @beeline.ru.':'Вы можете менять филиалы сотрудников продаж. Роли назначает администратор.'}</p>
      </div>
      {admin && <button className="bl-btn bl-btn--primary crm-primary" type="button" onClick={()=>{setAdding(true)}}><Plus size={18}/>Добавить модератора</button>}
    </div>
    {adding && <AddModerator close={()=>{setAdding(false)}} added={address=>{
      setAdding(false);setSearch('');update.reset();setAdded(address)
      void queryClient.invalidateQueries({queryKey:['sales']})
    }}/>}
    {added && <p role="status">Доступ к модерации выдан для {added}.</p>}
    {update.isSuccess && <p role="status">Изменения сохранены.</p>}
    {update.isError && <p role="alert">{errorMessage(update.error)}</p>}
    <section className="crm-card sales-list" aria-labelledby="staff-members-title">
      <div className="crm-table-title">
        <h2 id="staff-members-title">{admin?'Роли и филиалы':'Филиалы сотрудников'}</h2>
        <div className="crm-searchfield">
          <input type="search" aria-label="Поиск по почте" placeholder="Поиск по почте" value={search} onChange={event=>{setSearch(event.target.value)}}/>
          <Search size={20} aria-hidden="true"/>
        </div>
      </div>
      {team.isPending ? <p className="crm-muted sales-note" role="status">Загружаем сотрудников…</p> :
        team.error ? <div role="alert" className="sales-note">{errorMessage(team.error)} <button type="button" className="bl-btn bl-btn--s" onClick={()=>void team.refetch()}>Повторить</button></div> :
        !rows?.length ? <p className="crm-muted sales-note" role="status">{term?'Сотрудник с такой почтой не найден.':'Пока нет сотрудников.'}</p> :
        <table className="crm-table">
          <thead><tr><th scope="col">Рабочая почта</th><th scope="col">Роль</th><th scope="col">Филиал</th></tr></thead>
          <tbody>{rows.map(member=>{
            const {email:address,role:current} = member
            return <tr key={address}>
              <td data-field="Рабочая почта">{address}
                {'addedAt' in member && member.addedAt!==null && <small>Добавлен {dateTime.format(member.addedAt)} МСК</small>}
              </td>
              <td data-field="Роль">{admin && 'branch' in member
                ? <EditField key={current} current={current} label={'Роль · '+address} options={salesRoles} disabled={update.isPending}
                    save={role=>{save({email:address,role})}}/>
                : roles[current]}</td>
              <td data-field="Филиал">{'branch' in member
                ? <EditField key={member.branch} current={member.branch} label={'Филиал · '+address} options={branches} disabled={update.isPending}
                    save={branch=>{save({email:address,branch})}}/>
                : '—'}</td>
            </tr>
          })}</tbody>
        </table>}
    </section>
  </AccountCabinet>
}
