import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Select } from '../ui'
import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useSearchParams } from 'react-router'
import { ArrowLeftRight, ChartNoAxesCombined, Check, CircleDot, ClipboardList, Columns3, GripVertical, List, RefreshCw, Search } from 'lucide-react'
import { campaignLabels, campaignStages, progressLabel, type BoardCard, type DashboardList } from '../../shared/cabinet-dashboard'
import type { SalesSelection } from '../../shared/sales'
import { SalesFilters } from './SalesFilters'
import { useCabinetData } from './cabinet-data'
import { StaffError, staffRequest } from './staff-request'
import { CabinetDashboard } from './CabinetDashboard'
import { CabinetDialog } from './AccountCabinet'
import type { PartnerCampaignStatus } from '../../shared/mvp-promo'
import type { V4Submission } from '../../shared/v4-staff'
import { campaignSelection, salesFields, staffReadiness, staffReturnState, tasksPath } from './staff-flow'
import { useStaffPosition } from './StaffTasks'
import './campaign-board.css'

const date = new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',timeZone:'Europe/Moscow'})
const submissionPath = (id:string) => '/submissions/'+encodeURIComponent(id)
const detail = (id:string) => '/app/staff/'+encodeURIComponent(id)
const stages = campaignStages.filter(stage=>stage!=='authorization')

function knownStageBlock(card:BoardCard, target:PartnerCampaignStatus) {
  if (target==='contract' || target==='archived') return ''
  if (card.progress==='signature') return 'Дождитесь подписанного договора от партнёра.'
  if (card.progress==='signature_review') return 'Подтвердите подпись в карточке кампании.'
  return ''
}

function stageBlock(card:BoardCard, current:V4Submission, target:PartnerCampaignStatus) {
  if (target==='archived') return ''
  const readiness=staffReadiness(current)
  if (readiness.expired) return 'Срок предложения истёк. Для нового периода создайте кампанию на основе этой.'
  if (current.contract && !readiness.contractReady && target!=='contract')
    return current.contract.signedCopyName ? 'Подтвердите подпись в карточке кампании.' : 'Дождитесь подписанного договора от партнёра.'
  return target==='published' && !readiness.ready ? readiness.blocker : knownStageBlock(card,target)
}

export function CampaignBoard({email,admin,onExpired}:{email:string;admin:boolean;onExpired:()=>void}) {
  const client=useQueryClient()
  const refreshing=useIsFetching({queryKey:['v4-staff',email]})>0
  const storageKey='cabinet-ui/offer-view/'+email
  const [preferred,setPreferred]=useState<'board'|'list'>(()=>{try{return localStorage.getItem(storageKey)==='list'?'list':'board'}catch{return 'board'}})
  const location=useLocation(), [params,setParams]=useSearchParams()
  const locationState: unknown = location.state
  const state = locationState && typeof locationState === 'object' ? locationState : null
  const sales=admin ? campaignSelection(state) : undefined
  const search = state && 'cabinetSearch' in state && typeof state.cabinetSearch === 'string' ? state.cabinetSearch : ''
  const view=params.get('view')==='list' || (!params.has('view') && params.has('status')) ? 'list' : params.get('view')==='board' ? 'board' : preferred
  const [clientCard,setClientCard]=useState<BoardCard|null>(null)
  const [busy,setBusy]=useState(''), [drag,setDrag]=useState<BoardCard|null>(null), [over,setOver]=useState('')
  const [result,setResult]=useState<{text:string;error?:boolean;id?:string}|null>(null)
  const [choosing,setChoosing]=useState<BoardCard|null>(null)
  const [confirmation,setConfirmation]=useState<{card:BoardCard;status:PartnerCampaignStatus}|null>(null)
  const revealSearch=useRef(false)
  const touch=useRef<{card:BoardCard;x:number;y:number;moved:boolean}|null>(null)
  const lock=useRef(false), lanes=useRef<HTMLDivElement>(null)
  const board=useQuery({queryKey:['v4-staff',email,'board',...(sales?[sales]:[])],queryFn:({signal})=>staffRequest<BoardCard[]>('/board',{signal,body:sales}),retry:false,refetchInterval:15_000,gcTime:0})
  useStaffPosition(view==='board' && board.isSuccess)
  function submissionQuery(id:string) {
    return {
      queryKey:['v4-staff',email,'submission',id],
      queryFn:({signal}:{signal:AbortSignal})=>staffRequest<V4Submission>(submissionPath(id),{signal}),
      retry:false,
    }
  }
  const submission=useQuery({...submissionQuery(choosing?.id??''),enabled:!!choosing,refetchOnWindowFocus:false})
  const current=submission.data
  const stageOptions=choosing && current && !submission.isFetching && !submission.isError &&
    current.status===choosing.status && current.review.version===choosing.version
    ? stages.map(stage=>({stage,selected:stage===choosing.status,reason:stage===choosing.status?'':stageBlock(choosing,current,stage)}))
    : null
  const stageReasons=[...new Set(stageOptions?.flatMap(({reason})=>reason?[reason]:[])??[])]
  const expired=[board.error,submission.error].some(error=>error instanceof StaffError && error.status===401)
  useEffect(()=>{if(expired)onExpired()},[expired,onExpired])
  const normalizedSearch=search.trim().toLocaleLowerCase('ru')
  const cards=(board.data??[]).filter(card=>[card.name,card.title,card.code,card.inn,card.email].join(' ').toLocaleLowerCase('ru').includes(normalizedSearch))
  const tasks=useCabinetData<DashboardList>('/dashboard/rows?status=attention',view==='board')
  const taskCount=view==='board' ? tasks.data?.total ?? 0 : 0
  useEffect(()=>{
    if (view!=='board' || !board.data || !revealSearch.current) return
    revealSearch.current=false
    const container=lanes.current
    const first=container?.querySelector<HTMLElement>('.cb-card')?.closest<HTMLElement>('[data-lane]')
    if (container && first && (normalizedSearch || sales)) {
      const bounds=container.getBoundingClientRect(), column=first.getBoundingClientRect()
      if(column.left<bounds.left || column.right>bounds.right)container.scrollLeft+=column.left-bounds.left
    }
  },[view,board.data,search,normalizedSearch,sales])
  function updateSales(next?:Partial<SalesSelection>) {
    const updated=new URLSearchParams(params)
    updated.delete('page')
    if(!next){updated.delete('status');updated.delete('days')}
    revealSearch.current=view==='board'
    setParams(updated,{replace:true,preventScrollReset:true,state:{
      cabinetSearch:next?search:'',campaignSales:next?{...salesFields(),...sales,...next}:undefined,
    }})
  }
  function updateSearch(value:string) {
    revealSearch.current=true
    setParams(params,{replace:true,preventScrollReset:true,state:{...state,cabinetSearch:value}})
  }
  function switchView(next:typeof view) {
    revealSearch.current=next==='board'
    const updated=new URLSearchParams(params)
    updated.set('view',next)
    if (next==='board') {updated.delete('status');updated.delete('page')}
    setParams(updated,{replace:true,state})
    setPreferred(next)
    try {localStorage.setItem(storageKey,next)} catch { /* Retain the in-memory preference. */ }
  }
  function endDrag(){touch.current=null;setDrag(null);setOver('')}
  function requestMove(card:BoardCard,status:PartnerCampaignStatus) {
    setResult(null)
    if (card.status==='published' || status==='archived') {
      setConfirmation({card,status})
    } else {
      void move(card,status)
    }
  }
  async function dropCard(card:BoardCard,status:PartnerCampaignStatus) {
    endDrag()
    if (lock.current || confirmation || card.status===status || status==='authorization') return
    const knownBlock=knownStageBlock(card,status)
    if (knownBlock) {
      setResult({text:knownBlock,error:true,id:card.id})
      return
    }
    if (status==='archived') {
      requestMove(card,status)
      return
    }
    lock.current=true
    setBusy(card.id)
    setResult(null)
    let current:V4Submission
    try {
      current=await client.query(submissionQuery(card.id))
    } catch (error) {
      if (error instanceof StaffError && error.status===401) onExpired()
      else setResult({text:'Не удалось проверить этапы кампании. Попробуйте ещё раз.',error:true,id:card.id})
      return
    } finally {
      lock.current=false
      setBusy('')
    }
    if (current.status!==card.status || current.review.version!==card.version) {
      setResult({text:'Кампания изменилась. Откройте её и проверьте текущий этап.',error:true,id:card.id})
      void board.refetch()
      return
    }
    const reason=stageBlock(card,current,status)
    if (reason) setResult({text:reason,error:true,id:card.id})
    else requestMove(card,status)
  }
  async function move(card:BoardCard,status:PartnerCampaignStatus) {
    if (lock.current || card.status===status) return
    lock.current=true;setBusy(card.id);setResult(null)
    try {
      const saved=await staffRequest<{warning?:string}>(submissionPath(card.id)+'/stage',{body:{status,version:card.version}})
      setResult({text:card.name+' · '+(card.title||card.code||'Кампания')+' · '+campaignLabels[status]+(saved.warning?' · '+saved.warning:'')})
      for(const key of [['v4-staff',email],['mvp-campaigns'],['mvp-receipt'],['market'],['market-detail'],['market-search']]) {
        void client.invalidateQueries({queryKey:key})
      }
    } catch(error){
      if(error instanceof StaffError && error.status===401)onExpired()
      else setResult({text:error instanceof Error ? error.message : 'Не удалось изменить этап.',error:true,id:card.id})
    }
    finally{if(view==='board')await board.refetch();else await client.invalidateQueries({queryKey:['v4-staff',email,'dashboard']});lock.current=false;setBusy('')}
  }
  function laneAt(e:PointerEvent) {
    return document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-lane]')?.dataset.lane as PartnerCampaignStatus|undefined
  }
  function handleTouchMove(e:PointerEvent) {
    const current=touch.current, container=lanes.current
    if (!current || !container) return
    const bounds=container.getBoundingClientRect()
    if (!current.moved && Math.hypot(e.clientX-current.x,e.clientY-current.y)<6) return
    current.moved=true;setDrag(current.card)
    if(e.clientX<bounds.left+50)container.scrollLeft-=24
    else if(e.clientX>bounds.right-50)container.scrollLeft+=24
    setOver(laneAt(e)??'')
  }
  function changeControl(card:BoardCard){
    return <button type="button" className="cb-move" title="Сменить этап" aria-haspopup="dialog"
      aria-label={'Сменить этап · '+[card.name,card.title].filter(Boolean).join(' · ')} aria-disabled={!!busy} onClick={()=>{if(!lock.current)setChoosing(card)}}><ArrowLeftRight size={16} aria-hidden="true"/></button>
  }
  return <><section className="cb-page">
    <div className="crm-page-heading"><h1>кампании</h1><div className="crm-heading-actions">
      <button type="button" className="crm-icon" title="Обновить кампании" aria-label="Обновить кампании" disabled={refreshing}
        onClick={()=>void client.invalidateQueries({queryKey:['v4-staff',email]})}><RefreshCw size={17}/></button>
      {board.data && <button type="button" className="bl-btn cb-tasks-link ca-shortcut" onClick={()=>{
        const target=document.getElementById('analytics')
        target?.scrollIntoView({block:'start'})
        target?.focus({preventScroll:true})
      }}><ChartNoAxesCombined size={17}/>Аналитика</button>}
      {taskCount>0 && <Link className="bl-btn cb-tasks-link" to={tasksPath} aria-label={'Задачи · '+String(taskCount)}>
        <ClipboardList size={17} aria-hidden="true"/>Задачи <span>{taskCount}</span>
      </Link>}</div></div>
    <div className="cb-toolbar"><div className="cb-views" role="group" aria-label="Вид кампаний">
      <button aria-pressed={view==='board'} onClick={()=> { switchView('board'); }}><Columns3 size={16}/>канбан</button>
      <button aria-pressed={view==='list'} onClick={()=> { switchView('list'); }}><List size={17}/>список</button></div>
      {view==='board'&&<label className="crm-searchfield"><Search size={17}/><input type="search" aria-label="Поиск кампаний" placeholder="Организация, предложение, ИНН, промокод или почта" value={search} maxLength={120} onChange={e=> { updateSearch(e.target.value); }}/></label>}
      {admin && <div className="cb-sales" role="group" aria-label="Фильтры продаж">
        <SalesFilters email={email} filters={sales ?? salesFields()} update={updateSales} selectClassName="cb-stage-select"/>
        {sales && <button className="sf-link" type="button" onClick={()=>{updateSales()}}>Сбросить фильтры</button>}
      </div>}
    </div>
    {result && <p className={result.error?'bl-notice bl-notice--error staff-retry':'bl-notice bl-notice--success cb-feedback'} role={result.error?'alert':'status'}>{result.text} {result.id&&<Link to={detail(result.id)} state={staffReturnState(location)}>Открыть кампанию</Link>}</p>}
    {board.isError && !expired && <div className="bl-notice staff-retry" role="alert">Не удалось загрузить кампании. <button type="button" className="bl-btn bl-btn--s" disabled={board.isFetching} onClick={()=>void board.refetch()}>Повторить</button></div>}
    {view==='board' && board.isPending && <p role="status">Загружаем кампании…</p>}
    {view==='board' && board.data && <div className="cb-board-tools">
      <label className="cb-stage-jump">К этапу <Select className="cb-stage-select" aria-label="Перейти к этапу" value="" onChange={e=>{
        const container=lanes.current
        const column=container?.querySelector<HTMLElement>('[data-lane="'+e.target.value+'"]')
        if(column&&container)container.scrollLeft+=column.getBoundingClientRect().left-container.getBoundingClientRect().left
      }}><option value="" disabled>Выберите этап</option>{campaignStages.map(stage=><option key={stage} value={stage}>{campaignLabels[stage]} · {cards.filter(c=>c.status===stage).length}</option>)}</Select></label>
      {(search.trim() || sales) && <div className="cb-search-feedback"><span role="status">Найдено · {cards.length}</span>
        {search.trim() && <button className="bl-btn bl-btn--s" type="button" onClick={()=> { updateSearch(''); }}>Очистить поиск</button>}</div>}
    </div>}
    {view==='board' && board.data && <div ref={lanes} className="cb-lanes" data-dragging={!!drag} aria-label="Доска кампаний" tabIndex={0}>
      {campaignStages.map(stage=>{
        const group=cards.filter(c=>c.status===stage)
        return <section key={stage} data-lane={stage} aria-label={campaignLabels[stage]} className={'cb-lane'+(over===stage?' cb-over':'')}
          onDragOver={e=>{if(stage!=='authorization' && drag && !busy){e.preventDefault();e.dataTransfer.dropEffect='move';setOver(stage)}}}
          onDrop={e=>{e.preventDefault();if(drag)void dropCard(drag,stage)}}>
          <header><CircleDot size={13} className="cb-lane-icon" aria-hidden="true"/><h2>{campaignLabels[stage]}</h2><span>{group.length}</span></header>
          <div className="cb-stack">{group.map(card=>{
            const href=card.kind==='contract'?'/app/staff/contract/'+encodeURIComponent(card.id):detail(card.id)
            const returnState=staffReturnState(location)
            const name=card.name||card.title
            const title=card.title||name
            return <article key={card.id} className="cb-card" aria-label={card.kind==='client'?name:title} data-dragging={drag?.id===card.id} aria-busy={busy===card.id}
              draggable={card.kind==='campaign' && !busy} onDragStart={e=>{e.dataTransfer.setData('text/plain',card.id);e.dataTransfer.effectAllowed='move';setDrag(card)}} onDragEnd={endDrag}>
              <div className="cb-card-top">
                {card.kind==='client' ? <span className="cb-company">{name}</span> : <Link className="cb-company" draggable={false} to={href} state={returnState}>{name}</Link>}
                {card.kind==='campaign' && <span className="cb-grip" aria-hidden="true"
                  onPointerDown={e=>{if(e.pointerType==='mouse'||lock.current)return;e.currentTarget.setPointerCapture(e.pointerId);touch.current={card,x:e.clientX,y:e.clientY,moved:false}}}
                  onPointerMove={handleTouchMove} onPointerCancel={endDrag} onPointerUp={e=>{const target=laneAt(e);if(touch.current?.moved&&target)void dropCard(card,target);else endDrag()}}><GripVertical size={16}/></span>}
              </div>
              {card.kind==='client' ? <button className="cb-client" onClick={()=> { setClientCard(card); }}>{title}</button>
                : title!==name && <Link className="cb-offer" draggable={false} to={href} state={returnState}>{title}</Link>}
              <div className="cb-card-meta">
                {card.code && <small>Промокод <span>{card.code}</span></small>}
                {card.inn && <small className="cb-inn">ИНН {card.inn}</small>}
                {card.kind==='client' && !card.inn && card.email!==name && <small>{card.email}</small>}
                {card.kind!=='client' && !card.code && <small>{date.format(card.submittedAt)}</small>}
              </div>
              <footer><span className="cb-card-stage"><CircleDot size={13} aria-hidden="true"/>{progressLabel(card.progress??card.status,true)}</span>
                {card.kind==='campaign' && changeControl(card)}</footer>
            </article>
          })}
          {!group.length && <p className="cb-empty">{search||sales?'Нет совпадений':stage==='authorization'?'Нет клиентов':'Нет кампаний'}</p>}</div>
        </section>
      })}</div>}
    {clientCard && <CabinetDialog title={clientCard.name} close={()=> { setClientCard(null); }} variant="command">
      <p>Клиент вошёл в кабинет. Договор ещё не сформирован.</p>
      <dl className="staff-fields"><div><dt>Почта</dt><dd>{clientCard.email}</dd></div>
        {clientCard.inn&&<div><dt>ИНН</dt><dd>{clientCard.inn}</dd></div>}
        {clientCard.submittedAt>0&&<div><dt>Первый вход</dt><dd>{date.format(clientCard.submittedAt)}</dd></div>}</dl>
    </CabinetDialog>}
    {choosing && <CabinetDialog title="Сменить этап" variant="command" close={()=> { setChoosing(null); }}>
      <p className="cb-choice-title"><strong>{choosing.name}</strong>{choosing.title!==choosing.name && choosing.title && <span>{choosing.title}</span>}</p>
      <p className="bl-caption">Текущий этап · {progressLabel(choosing.progress??choosing.status,true)}</p>
      {submission.isFetching && <p role="status">Проверяем доступные этапы…</p>}
      {submission.isError && !expired && <p role="alert">Не удалось проверить этапы кампании. <button className="bl-btn bl-btn--s" type="button" onClick={()=>void submission.refetch()}>Повторить</button></p>}
      {current && !submission.isFetching && !submission.isError && !stageOptions &&
        <p role="status">Кампания изменилась. Откройте её и проверьте текущий этап.</p>}
      {stageOptions && <div className="cb-stage-options">{stageOptions.map(({stage,selected,reason})=>
        <button type="button" key={stage} aria-pressed={selected} disabled={selected||!!reason}
          aria-describedby={reason?'cb-stage-reason-'+String(stageReasons.indexOf(reason)):undefined}
          onClick={()=>{setChoosing(null);requestMove(choosing,stage)}}>
          {campaignLabels[stage]}{selected && <Check size={16} aria-hidden="true"/>}
        </button>
      )}</div>}
      {stageReasons.length>0 && <div className="cb-stage-reasons">{stageReasons.map((reason,index)=>
        <p id={'cb-stage-reason-'+String(index)} key={reason}>{reason}</p>
      )}</div>}
      <Link className="bl-btn sf-action cb-open-detail" to={detail(choosing.id)} state={staffReturnState(location)}>Открыть кампанию</Link>
    </CabinetDialog>}
    {confirmation && <CabinetDialog title={confirmation.card.status==='published'?'Снять предложение с витрины?':'Перенести кампанию в архив?'} variant="command" close={()=> { setConfirmation(null); }}>
      <p className="cb-choice-title"><strong>{confirmation.card.name}</strong>{confirmation.card.title!==confirmation.card.name && confirmation.card.title && <span>{confirmation.card.title}</span>}</p>
      {confirmation.card.status==='published' && <p>Предложение исчезнет с витрины, и клиенты больше не смогут получить промокод.</p>}
      <p className="bl-caption">Новый этап · {campaignLabels[confirmation.status]}</p>
      <div className="cb-confirm-actions">
        <button type="button" className="bl-btn sf-action" data-dialog-focus onClick={()=> { setConfirmation(null); }}>Отмена</button>
        <button type="button" className="bl-btn sf-action sf-primary" onClick={()=>{
          setConfirmation(null)
          void move(confirmation.card,confirmation.status)
        }}>{confirmation.status==='archived'?'Перенести в архив':'Снять с витрины'}</button>
      </div>
    </CabinetDialog>}
  </section>
    <CabinetDashboard staffBoard={board.data} sales={sales} showTable={view==='list'} rowAction={changeControl} openClient={setClientCard}/>
  </>
}
