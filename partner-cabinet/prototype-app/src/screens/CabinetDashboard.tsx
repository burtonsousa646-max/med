import { useEffect, useRef, useState, type ReactNode } from 'react'
import { analytics } from '../analytics'
import { Select } from '../ui'
import { useQuery } from '@tanstack/react-query'
import { promoOffer } from '../../shared/campaign-market'
import { partnerPreviewPath } from '../../shared/market'
import type { Receipt } from '../../shared/mvp-promo'
import type { SalesSelection } from '../../shared/sales'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { ArrowDownUp, ChevronLeft, ChevronRight, Columns3, Download, FileSearch, FolderOpen, ListFilter, MoreHorizontal, Plus, Search, X } from 'lucide-react'
import { campaignProgress, progressLabel, progressLabels, channelLabels, dashboardFilter, dashboardPageSize, type BoardCard, type DashboardOverview, type DashboardList, type DashboardRow } from '../../shared/cabinet-dashboard'
import { CabinetDialog, CampaignStatus } from './AccountCabinet'
import { CabinetOverview, RecentEvents } from './CabinetOverview'
import { campaignRowPath, partnerRowTitle, useCabinetData } from './cabinet-data'
import { mvpRequest,useMvpSession } from './MvpSession'
import { staffReturnState } from './staff-flow'
import { SalesCells, SalesHeaders, salesColumnLabels, salesSortOptions } from './SalesFilters'
import { useStaffPosition } from './StaffTasks'
import { PartnerDrafts, usePartnerDrafts } from './PartnerDraft'
import { partnerDemo } from './mvp-demo'

const formatDate=new Intl.DateTimeFormat('ru-RU',{day:'2-digit',month:'short',year:'numeric',timeZone:'Europe/Moscow'})
const columns={date:'Дата',channel:'Место покупки',contact:'Контакт партнёра',...salesColumnLabels}
type Column = keyof typeof columns

function rowCaption(row:DashboardRow,staff:boolean) {
  if(staff || row.kind!=='campaign')return row.title || row.name
  return row.code ? 'Промокод '+row.code : ''
}

function rowLabel(row:DashboardRow,staff:boolean) {
  return staff ? [row.name,row.title,row.code].filter(Boolean).join(' · ') : [partnerRowTitle(row),row.code].filter(Boolean).join(' · ')
}

function PartnerRowAction({row}:{row:DashboardRow}) {
  if(row.status==='published' && row.publicId)return <Link to={partnerPreviewPath(row.publicId)} state={{fromCampaign:true}} onClick={()=> { analytics.event('mvp_public_offer_click',{source:'cabinet'}); }}>Открыть на витрине</Link>
  const path=campaignRowPath(row,false)
  if(row.progress==='signature')return <Link to={path+'?section=contract'}>{partnerDemo?'Как подписать договор':'Загрузить подписанный договор'}</Link>
  if(row.progress==='signature_review'||row.progress==='preparing')return <Link to={path}>Открыть кампанию</Link>
  if(row.status==='contract')return <Link to={row.kind==='contract'?path:path+'?section=contract'}>Открыть договор</Link>
  return <Link to={path}>{row.status==='review'?'Посмотреть условия':'Открыть кампанию'}</Link>
}

function exportRows(items:DashboardRow[],staff:boolean) {
  const cell=(v:string)=>'"'+(/^[\s]*[=+@-]/.test(v)?"'":'')+v.replace(/"/g,'""')+'"'
  const rows=[['Компания','Промокод','Предложение','Дата, МСК','Статус','Место покупки',...(staff?['ИНН','Контакт','Телефон','Почта']:[])],
    ...items.map(r=>[r.name,r.code,r.title,(r.submittedAt?formatDate.format(r.submittedAt):''),progressLabel(r.progress??r.status,staff),channelLabels[r.channel],...(staff?[r.inn,r.contactName,r.phone,r.email]:[])])]
  const file=new Blob(['\ufeff'+rows.map(row=>row.map(cell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'})
  const url=URL.createObjectURL(file), a=document.createElement('a')
  a.href=url;a.download='Кампании.csv';a.click();setTimeout(()=> { URL.revokeObjectURL(url); },1000)
}

export function CabinetDashboard({showTable=true,rowAction,openClient,staffBoard,sales}:{
  staffBoard?:BoardCard[]
  sales?:SalesSelection
  showTable?:boolean; rowAction?:(row:DashboardRow)=>ReactNode; openClient?:(row:DashboardRow)=>void
}={}) {
  const session=useMvpSession(), staff=!!session.role, home=staff?'/app/staff':'/app/campaigns'
  const [params,setParams]=useSearchParams(), location=useLocation()
  const locationState: unknown = location.state
  const submittedId = locationState && typeof locationState === 'object' &&
    'submittedId' in locationState && typeof locationState.submittedId === 'string' ? locationState.submittedId : undefined
  const submitted=useQuery({queryKey:['mvp-receipt',session.email,submittedId],enabled:!staff&&typeof submittedId==='string',
    queryFn:()=>{
      if (submittedId === undefined) throw new Error('Кампания не указана')
      return mvpRequest<Receipt>('/campaigns/'+encodeURIComponent(submittedId),undefined,session.email)
    },refetchInterval:10_000,retry:false})
  const incoming = locationState && typeof locationState === 'object' &&
    'cabinetSearch' in locationState && typeof locationState.cabinetSearch === 'string' ? locationState.cabinetSearch : ''
  const [search,setSearch]=useState(incoming)
  const searchParams=new URLSearchParams(params)
  searchParams.set('q',incoming)
  const admin=session.role==='admin'
  const filter=dashboardFilter(searchParams,admin)
  const [selected,setSelected]=useState<DashboardRow[]>([]), [action,setAction]=useState<DashboardRow|null>(null)
  const [settings,setSettings]=useState(false), [visible,setVisible]=useState<Record<Column,boolean>>({
    date:true,channel:false,contact:staff,branch:true,lead:true,manager:true,
  })
  const [exported,setExported]=useState('')
  const master=useRef<HTMLInputElement>(null), nav=useNavigate()
  const overview=useCabinetData<DashboardOverview>('/dashboard',staff,sales)
  const request=new URLSearchParams({q:filter.q,status:filter.status,page:String(filter.page),sort:filter.sort,days:String(filter.days)})
  const list=useCabinetData<DashboardList>(`/dashboard/rows?${request.toString()}`,showTable,sales)
  useStaffPosition(staff && showTable && list.isSuccess)
  const source=staff?staffReturnState(location):undefined
  const emptyStage=staff && !sales && !filter.q && !filter.days && (filter.status==='review' || filter.status==='attention' || filter.status==='contract')
  const rows=list.data?.items??[], total=list.data?.total??0, page=list.data?.page??filter.page
  const selectedIds=new Set(selected.map(r=>r.id)), all=rows.length>0&&rows.every(r=>selectedIds.has(r.id))
  const some=rows.some(r=>selectedIds.has(r.id)), filtered=!!(filter.q||filter.status||filter.days||sales)
  const drafts=usePartnerDrafts(!staff)
  const emptyWorkspace=!staff && list.isSuccess && !total && !filtered
  const attention=useCabinetData<DashboardList>('/dashboard/rows?status=attention',!staff && !filtered && total>0)
  const task=attention.data?.items[0]
  const resumeDraft=emptyWorkspace && drafts.rows.length===1
  const firstCampaign=emptyWorkspace && drafts.drafts.isSuccess && !drafts.rows.length
  const detail=(r:DashboardRow)=>campaignRowPath(r,staff)
  useEffect(()=>{setSearch(incoming)},[incoming])
  useEffect(()=>{setSelected([]);setExported('')},[filter.q,filter.status,filter.days,sales?.branch,sales?.lead,sales?.manager])
  useEffect(()=>{if(master.current)master.current.indeterminate=some&&!all},[some,all])
  function change(values:Partial<Record<'q' | 'page' | 'status' | 'view' | 'sort' | 'days',string>>) {
    const next=new URLSearchParams(params)
    for(const [key,value] of Object.entries(values)){if(key==='q')continue;if(value)next.set(key,value);else next.delete(key)}
    if(!Object.hasOwn(values,'page'))next.delete('page')
    setParams(next,{replace:true,preventScrollReset:true,state:{cabinetSearch:values.q??incoming,campaignSales:sales}})
  }
  function download(items:DashboardRow[]){
    exportRows(items,staff);setExported(`Файл CSV подготовлен · записей ${items.length}`);setAction(null)
  }
  const summary=overview.isError?<div className="crm-feedback" role="alert">Не удалось загрузить сводку. <button className="bl-btn" onClick={()=>void overview.refetch()}>Повторить</button></div>
      :<CabinetOverview data={overview.data} board={staffBoard}/>
  return <>
    {!staff && <><div className="crm-page-heading"><div><h1>рекламные кампании</h1><p>Предложения ваших организаций и их публикация на витрине.</p></div>
      <div className="crm-heading-actions">
      {!firstCampaign && <Link className={resumeDraft?'bl-btn':'bl-btn bl-btn--primary crm-primary'} to="/app/campaigns/new" onClick={()=> { analytics.event('mvp_create_click',{source:'cabinet'}); }}><Plus size={17}/>новая кампания</Link>}</div></div>
      {!filtered && total>0 && task?.progress==='signature' && <section className="crm-card mvp-pending-task" aria-labelledby="pending-task">
        <div><h2 id="pending-task">{progressLabel(task.progress)}</h2><p>{rowLabel(task,false)}</p></div>
        <div className="bl-row"><PartnerRowAction row={task}/>
          {attention.data && attention.data.total>1 && <Link to="?status=attention">Все задачи · {attention.data.total}</Link>}
        </div>
      </section>}
      {!filtered && <PartnerDrafts {...drafts} highlight={resumeDraft}/>}
      {firstCampaign && <section className="crm-card crm-empty"><h2>Создайте первую кампанию</h2><p>Опишите акцию или вставьте ссылку на сайт. Вернуться к черновику можно в любой момент.</p><Link className="bl-btn bl-btn--primary" to="/app/campaigns/new" onClick={()=> { analytics.event('mvp_create_click',{source:'cabinet'}); }}>Создать кампанию</Link></section>}
      {submittedId !== undefined && submitted.data&&<section className="crm-card" role="status"><h2>{promoOffer(submitted.data.promo).title}</h2>
        <p>Текущий этап · {progressLabel(campaignProgress(submitted.data))}</p>
        <Link to={home+'/'+submittedId}>Открыть кампанию</Link></section>}</>}
    {showTable && !emptyWorkspace && <section className="crm-card crm-table-card" aria-label="Список кампаний" aria-busy={list.isFetching}>
      <div className="crm-table-title"><h2>{staff?'все кампании':'мои кампании'}</h2><button className="crm-icon" onClick={()=> { setSettings(true); }} aria-label="Настроить столбцы" title="Настроить столбцы"><Columns3/></button></div>
      <div className="crm-table-controls"><form className="crm-searchfield" onSubmit={e=>{e.preventDefault();change({q:search.trim()})}}>
        <button type="submit" aria-label="Найти"><Search size={17}/></button><input type="search" aria-label={staff?'Поиск по названию компании, ИНН или почте':'Поиск по кампании'} placeholder={staff?'Компания, ИНН, почта или промокод':'Название или промокод'} value={search} maxLength={120} onChange={e=>{setSearch(e.target.value);change({q:e.target.value})}}/></form>
        <Select className="crm-filter-select" leadingIcon={<ListFilter size={16} aria-hidden="true"/>} aria-label="Фильтр по статусу" value={filter.status} onChange={e=> { change({status:e.target.value}); }}><option value="">Все статусы</option><option value="attention">Требуют внимания</option>
          {(Object.keys(progressLabels) as (keyof typeof progressLabels)[]).filter(stage=>stage!=='awaiting_payment' && (staff||stage!=='authorization')).map(stage=><option key={stage} value={stage}>{staff && (stage==='review'||stage==='contract') ? 'Этап «'+progressLabel(stage)+'»' : progressLabel(stage,staff)}</option>)}</Select>
        {filter.days>0 && <button className="bl-btn bl-btn--s" onClick={()=> { change({days:''}); }}>Запуски за {filter.days} дней <X size={14} aria-label="Снять фильтр периода"/></button>}
        <Select className="crm-filter-select" leadingIcon={<ArrowDownUp size={16} aria-hidden="true"/>} aria-label="Сортировка" value={filter.sort} onChange={e=> { change({sort:e.target.value}); }}>
          <option value="newest">Сначала новые</option><option value="oldest">Сначала старые</option><option value="name">По компании</option>
          {admin && salesSortOptions}
        </Select></div>
      {selected.length>0 && <div className="crm-selection"><span>Выбрано · {selected.length}</span><button onClick={()=> { download(selected); }}><Download size={15}/>Скачать CSV</button><button onClick={()=> { setSelected([]); }} aria-label="Снять выбор"><X size={16}/></button></div>}
      {exported&&<p className="crm-exported" role="status">{exported}</p>}
      {list.isPending?<div className="crm-list-load" role="status" aria-busy="true">Загружаем кампании…<i/><i/><i/></div>:
        list.isError?<div className="crm-feedback" role="alert">{list.error.message} <button className="bl-btn" onClick={()=>void list.refetch()}>Повторить</button></div>:
        rows.length===0?<div className="crm-empty"><FileSearch/><h3>{emptyStage?(filter.status==='attention'?'Все задачи обработаны':filter.status==='review'?'Сейчас на модерации нет кампаний':'На этапе договора нет кампаний'):filtered?'Ничего не найдено':staff?'Пока нет кампаний':'Пока нет запущенных кампаний'}</h3>
          <p>{emptyStage?'Здесь появятся новые кампании, когда они перейдут на этот этап.':filtered?'Попробуйте другое название или сбросьте фильтры.':staff?'Здесь появятся кампании, которые запустят партнёры.':'Создайте первую кампанию.'}</p>
          {filtered && !sales?<button className="bl-btn" onClick={()=> { change({q:'',status:'',days:''}); }}>Сбросить фильтры</button>:null}</div>:
        <div className="crm-table-scroll" tabIndex={0} aria-label="Таблица с горизонтальной прокруткой"><table className="crm-table"><thead><tr>
          <th><label className="crm-master"><input type="checkbox" ref={master} aria-label="Выбрать всю страницу" checked={all} onChange={()=> { setSelected(current=>[...current.filter(r=>!rows.some(item=>item.id===r.id)),...(all?[]:rows)]); }}/><span>Выбрать страницу</span></label></th>
          <th scope="col">{staff?'Компания и предложение':'Предложение'}</th>{visible.contact&&staff&&<th scope="col">Контакт партнёра</th>}
          {admin && <SalesHeaders sort={filter.sort} visible={visible} onSort={sort=>{change({sort})}}/>}
          {visible.date&&<th scope="col">Дата, МСК</th>}{visible.channel&&<th scope="col">Место покупки</th>}<th scope="col">Статус</th><th aria-label="Действия"/></tr></thead>
          <tbody>{rows.map(r=><tr key={r.id} data-selected={selectedIds.has(r.id)}><td><input type="checkbox" aria-label={'Выбрать · '+rowLabel(r,staff)} checked={selectedIds.has(r.id)} onChange={()=> { setSelected(current=>selectedIds.has(r.id)?current.filter(s=>s.id!==r.id):[...current,r]); }}/></td>
            <td className="crm-row-title">{r.kind==='client'?<button className="cb-client" onClick={()=>openClient?.(r)}>{r.name}</button>:<Link to={detail(r)} state={source} aria-label={staff?rowLabel(r,true):undefined}>{staff?r.name:partnerRowTitle(r)}</Link>}<small>{rowCaption(r,staff)}</small>{staff&&<small>{[r.code,r.inn&&'ИНН '+r.inn,r.city].filter(Boolean).join(' · ')}</small>}</td>
            {visible.contact&&staff&&<td className="crm-row-meta">{r.contactName&&<strong>{r.contactName}</strong>}{r.phone&&<small>{r.phone}</small>}{r.email||'—'}</td>}
            {admin && <SalesCells row={r} visible={visible}/>}
            {visible.date&&<td className="crm-row-meta">{r.submittedAt?<time dateTime={new Date(r.submittedAt).toISOString()}>{formatDate.format(r.submittedAt)}</time>:'—'}</td>}
            {visible.channel&&<td className="crm-row-meta">{channelLabels[r.channel]}</td>}<td className="crm-row-status"><CampaignStatus status={r.status} progress={r.progress} staff={staff}/>{!staff && <small className="crm-next-action"><PartnerRowAction row={r}/></small>}</td>
            <td className="crm-row-action">{r.kind==='campaign'&&rowAction?.(r)}<button type="button" className="crm-icon" aria-haspopup="dialog" aria-label={'Действия · '+rowLabel(r,staff)} onClick={()=> { setAction(r); }}><MoreHorizontal/></button></td></tr>)}</tbody></table></div>}
      {list.isSuccess && total>0 && <footer className="crm-pagination"><span aria-live="polite">{(page-1)*dashboardPageSize+1}–{Math.min(total,page*dashboardPageSize)} из {total}</span>
        <div><button className="crm-icon" aria-label="Предыдущая страница" disabled={page===1} onClick={()=> { change({page:String(page-1)}); }}><ChevronLeft/></button>
          <span>{page} / {Math.ceil(total/dashboardPageSize)}</span><button className="crm-icon" aria-label="Следующая страница" disabled={page*dashboardPageSize>=total} onClick={()=> { change({page:String(page+1)}); }}><ChevronRight/></button></div></footer>}
    </section>}
    {staff&&<div className="ca-anchor" id="analytics" tabIndex={-1}>{summary}</div>}
    {staff&&overview.data&&<RecentEvents data={overview.data} staff={staff} onOpen={id=>void nav('/app/staff/'+encodeURIComponent(id),{state:source})}/>}
    {!staff&&partnerDemo&&<div><a className="bl-btn" href="/app/?preview=staff" target="_blank" rel="noopener noreferrer">Открыть демо сотрудника</a></div>}
    {settings&&<CabinetDialog title="Столбцы таблицы" close={()=> { setSettings(false); }} variant="command"><div className="crm-options">{(Object.keys(columns) as Column[])
      .filter(c=>c==='contact'?staff:admin || !(c in salesColumnLabels))
      .map(c=><label key={c}><input type="checkbox" checked={visible[c]} onChange={()=> { setVisible(v=>({...v,[c]:!v[c]})); }}/>{columns[c]}</label>)}</div></CabinetDialog>}
    {action&&<CabinetDialog title={staff?action.name:partnerRowTitle(action)} close={()=> { setAction(null); }} variant="command"><div className="crm-actions">
      <p>{rowCaption(action,staff)}</p><button onClick={()=>{if(action.kind==='client'){openClient?.(action);setAction(null)}else void nav(detail(action),{state:source})}}><FolderOpen size={18}/>{action.kind==='client'?'Открыть клиента':'Открыть кампанию'}</button>
      {staff&&action.kind==='campaign'&&<button onClick={()=>void nav(detail(action)+'?edit=1',{state:source})}>Редактировать на витрине</button>}
      {!staff&&action.inn===session.profile?.inn&&<button onClick={()=>void nav('/app/materials?campaign='+action.id)}>Создать постер A4</button>}
      <button onClick={()=> { download([action]); }}><Download size={18}/>Скачать строку CSV</button></div></CabinetDialog>}
  </>
}
