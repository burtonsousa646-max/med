import { useEffect, useLayoutEffect, useRef } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { ArrowDownUp, ArrowRight, BadgeCheck, CircleCheck, FileCheck2, ListFilter, Search, WalletCards } from 'lucide-react'
import type { BoardCard } from '../../shared/cabinet-dashboard'
import { Select } from '../ui'
import { isStaffTask, staffReturnState, staffOrigin, tasksPath } from './staff-flow'
import { StaffError, staffRequest } from './staff-request'

const taskTypes=[
  {id:'all',label:'К проверке',matches:isStaffTask},
  {id:'contract',label:'Договоры',matches:(c:BoardCard)=>['signature_review','contract'].includes(c.progress??c.status)},
  {id:'review',label:'Предложения',matches:(c:BoardCard)=>['review','preparing'].includes(c.progress??c.status)},
  {id:'payment',label:'Ожидают оплаты',matches:(c:BoardCard)=>!!c.unpaid},
]
function taskAction(card:BoardCard, payment:boolean){
  if (payment) return {text:'Проверить оплату',icon:WalletCards}
  switch(card.progress??card.status){
    case 'contract':return {text:'Проверить договор',icon:FileCheck2}
    case 'signature_review':return {text:'Проверить подпись',icon:FileCheck2}
    case 'preparing':return {text:'Проверить публикацию',icon:CircleCheck}
    default:return {text:'Проверить предложение',icon:BadgeCheck}
  }
}
function useQueue(email:string,enabled=true){
  return useQuery({queryKey:['v4-staff',email,'board'],queryFn:({signal})=>staffRequest<BoardCard[]>('/board',{signal}),enabled,retry:false,refetchInterval:15_000})
}
const received=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'})
function selectTasks(cards:BoardCard[],params:URLSearchParams,search:string){
  const filter=taskTypes.find(item=>item.id===params.get('task'))??taskTypes[0]
  const term=search.trim().toLowerCase()
  const matching=cards.filter(c=>c.kind==='campaign'&&[c.name,c.inn,c.title,c.code,c.email].join(' ').toLowerCase().includes(term))
  const rows=matching.filter(filter.matches)
  const sort=params.get('sort')??'oldest'
  if(sort==='name')rows.sort((a,b)=>a.name.localeCompare(b.name,'ru'))
  else rows.sort((a,b)=>(sort==='newest'?-1:1)*(a.submittedAt-b.submittedAt))
  return {filter,matching,rows,sort}
}

export function NextStaffTask({id,email}:{id:string;email:string}){
  const state:unknown=useLocation().state
  const origin=staffOrigin(state)
  const {data}=useQueue(email,!!origin?.tasks)
  if(!data || !origin?.tasks)return null
  const {rows}=selectTasks(data,origin.params,origin.search)
  const index=rows.findIndex(row=>row.id===id)
  const next=rows.at(index+1)??rows.at(0)
  return next && next.id!==id ? <Link className="sf-next" to={'/app/staff/'+encodeURIComponent(next.id)} state={state}
    title={next.name+' · '+next.title}>Следующая задача <ArrowRight size={17}/></Link> : null
}

// Сохраняем только координаты. Поиск остаётся в состоянии перехода, без контактов в URL.
let position:{key:string;y:number;x:number;lanes:number[]}|undefined
export function useStaffPosition(ready:boolean){
  const location=useLocation()
  const key=location.key, state:unknown=location.state
  const restored=useRef('')
  useLayoutEffect(()=>{
    if(!ready)return
    const saved=position
    const from:unknown=state
    const returnKey=from && typeof from==='object' && 'restoreStaffKey' in from ? from.restoreStaffKey : key
    const board=document.querySelector('.cb-lanes')
    const columns=Array.from(document.querySelectorAll('.cb-stack'))
    let frame=0
    if(saved && (saved.key===returnKey || saved.key===key) && restored.current!==key){
      frame=requestAnimationFrame(()=>{
        restored.current=key
        window.scrollTo(0,saved.y)
        if(board)board.scrollLeft=saved.x
        columns.forEach((lane,i)=>{lane.scrollTop=saved.lanes[i]??0})
      })
    }
    return ()=>{
      cancelAnimationFrame(frame)
      position={key,y:window.scrollY,x:board?.scrollLeft??0,lanes:columns.map(lane=>lane.scrollTop)}
    }
  },[key,state,ready])
}

export function StaffTasks({email,onExpired}:{email:string;onExpired:()=>void}){
  const location=useLocation()
  const {cabinetSearch}=staffReturnState(location)
  const [params,setParams]=useSearchParams()
  const queue=useQueue(email)
  const expired=queue.error instanceof StaffError&&queue.error.status===401
  useEffect(()=>{if(expired)onExpired()},[expired,onExpired])
  const {filter,matching,rows,sort}=selectTasks(queue.data??[],params,cabinetSearch)
  useStaffPosition(queue.isSuccess)
  useEffect(()=>{document.title='Задачи · партнерская платформа билайн'},[])
  function update(key:'q'|'task'|'sort',value:string){
    const next=new URLSearchParams(params)
    if(key!=='q')next.set(key,value)
    setParams(next,{replace:true,preventScrollReset:true,state:{cabinetSearch:key==='q'?value:cabinetSearch}})
  }
  return <section className="sf-queue">
    <div className="crm-page-heading"><h1>Задачи</h1></div>
    <div className="crm-card sf-tasks">
      <div className="sf-toolbar">
        <div className="sf-tabs" role="group" aria-label="Вид задачи">{taskTypes.map(type=>
          <button key={type.id} aria-pressed={filter===type} onClick={()=> { update('task',type.id); }}>
            {type.label}{queue.isSuccess&&<span>{matching.filter(type.matches).length}</span>}
          </button>)}</div>
        <div className="sf-filter">
          <label className="crm-searchfield"><Search size={18}/><input aria-label="Поиск задач" type="search" value={cabinetSearch} maxLength={120}
            placeholder="Организация, ИНН или предложение" onChange={e=> { update('q',e.target.value); }}/></label>
          <Select aria-label="Порядок задач" leadingIcon={<ArrowDownUp size={16}/>} value={sort} onChange={e=> { update('sort',e.target.value); }}>
            <option value="oldest">Сначала старые</option><option value="newest">Сначала новые</option><option value="name">По организации</option>
          </Select>
        </div>
      </div>
      {queue.isPending?<p className="crm-list-load" role="status">Загружаем задачи…</p>
        :queue.isError?<div role="alert" className="crm-empty">Не удалось загрузить задачи. <button className="bl-btn" onClick={()=>void queue.refetch()}>Повторить</button></div>
        :!rows.length?<div className="crm-empty sf-none" role="status">
          {cabinetSearch?<><ListFilter/><h2>Задач по запросу нет</h2><button className="bl-btn" onClick={()=> { update('q',''); }}>Очистить поиск</button></>
          :<><CircleCheck/><h2>{filter.id==='payment'?'Нет кампаний в ожидании оплаты':'Сейчас нет задач для проверки'}</h2>
            <p>{filter.id==='all'?'Здесь появятся договоры и предложения, когда потребуется ваша проверка.':'Посмотрите остальные задачи или откройте все кампании.'}</p>
            <Link to={filter.id==='all'?'/app/staff':tasksPath} className="bl-btn">{filter.id==='all'?'Все кампании':'К проверке'}</Link></>}
        </div>
        :<><div className="sf-row sf-labels" aria-hidden="true"><span>Организация</span><span>Предложение</span><span>Получено, МСК</span><span>Что сделать</span></div>
          <ul className="sf-rows">{rows.map(row=>{
            const {text,icon:Icon}=taskAction(row,filter.id==='payment')
            return <li key={row.id}><Link to={'/app/staff/'+encodeURIComponent(row.id)} state={staffReturnState(location)} className="sf-row">
              <span><strong>{row.name}</strong>{row.inn&&<small>ИНН {row.inn}</small>}</span>
              <span className="sf-offer-title">{row.title}{row.code&&<small>{row.code}</small>}</span>
              <time dateTime={new Date(row.submittedAt).toISOString()}>{received.format(row.submittedAt)}</time>
              <span className="sf-step" data-step={row.progress??row.status}><Icon size={18} aria-hidden="true"/>{text}<ArrowRight size={17}/></span>
            </Link></li>
          })}</ul></>}
    </div>
  </section>
}
