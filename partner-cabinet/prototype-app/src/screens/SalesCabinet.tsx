import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation, useSearchParams } from 'react-router'
import { ArrowLeft, ArrowRight, ChartNoAxesCombined, CircleHelp, Copy, Search } from 'lucide-react'
import { Select } from '../ui'
import { queryClient } from '../api'
import { campaignLabels } from '../../shared/cabinet-dashboard'
import { salesRegions } from '../../shared/sales-regions'
import type { SalesReport, SalesRow, SalesView } from '../../shared/sales'
import { LogoutButton, errorMessage, mvpRequest, sessionKey, useMvpSession } from './MvpSession'
import { AccountCabinet, CabinetDialog } from './AccountCabinet'
import { SalesCampaign, PaymentStatus } from './SalesCampaign'
import { BranchOverview } from './BranchOverview'
import { FunnelStages } from './StaffFunnel'
import './staff-flow.css'
import './partner-statistics.css'
import './staff-analytics.css'
import { EditField, useSalesUpdate } from './SalesEdit'

const stageLabels = [
  ['visits','Переходы'], ['registrations','Регистрации'], ['campaigns','Заявки'],
  ['signed','С договором'], ['sales','Публикации'], ['paid','Оплаты'],
] as const
const date = new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow'})
type Stage = 'signed'|'sales'|'paid'
const stageNames = {signed:'Кампании с договором',sales:'Опубликованные кампании',paid:'Оплаченные кампании'}
const percent = new Intl.NumberFormat('ru-RU',{style:'percent',maximumFractionDigits:1})

function Referral({code}:{code:string}) {
  const [message,setMessage] = useState('')
  const link = location.origin + '/?ref=' + code
  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setMessage('Ссылка скопирована')
    } catch { setMessage('Выделите ссылку и скопируйте её вручную.') }
  }
  return <section className="sales-link">
    <label htmlFor="sales-url">Моя ссылка для клиентов</label>
    <div><input className="bl-input" id="sales-url" readOnly value={link} onFocus={event=>{event.target.select()}}/>
      <button type="button" className="bl-btn bl-btn--primary crm-primary" onClick={()=>void copy()}>
        <Copy size={17}/> Скопировать
      </button></div>
    <span role="status">{message || 'Отправьте ссылку новому клиенту до первого входа.'}</span>
  </section>
}

function Funnel({totals,client,open,unpaid}:{totals:SalesReport['totals'];client:boolean;open:(stage?:Stage)=>void;unpaid:()=>void}) {
  const [help,setHelp] = useState(false)
  return <div className="partner-stats ca-report sales-report">
    <section className="crm-card ca-funnel" aria-label="Воронка продаж">
      <div className="ps-head"><div className="ca-name"><h2>Воронка продаж</h2>
        <button className="ca-help" aria-label="Как считаем воронку" aria-haspopup="dialog" onClick={()=>{setHelp(true)}}><CircleHelp size={17}/></button>
      </div></div>
      <p className="ca-dates">{client?'Учитываем только переходы по ссылке, которые привели к регистрации этого клиента.':'За всё время · Продажа засчитывается при первой публикации кампании.'}</p>
      <FunnelStages items={stageLabels.map(([id,label])=>({
        id,label,count:totals[id],
        open:id==='visits'||id==='registrations'?undefined:()=>{open(id==='campaigns'?undefined:id)},
      }))}/>
      <div className="ca-outcome">
        <span>Из заявок в продажи <strong>{totals.sales} из {totals.campaigns}{totals.campaigns?' · '+percent.format(totals.sales/totals.campaigns):''}</strong></span>
        {totals.unpaid>0 && <button type="button" onClick={unpaid}>Ждём оплату · {totals.unpaid}<ArrowRight size={16}/></button>}
      </div>
      {help && <CabinetDialog title="Как считаем воронку" variant="command" close={()=>{setHelp(false)}}>
        <div className="ca-method">
          <p>Переходы считаем по персональным ссылкам. В карточке клиента видны только переходы с подтверждённой регистрацией.</p>
          <p>Регистрация — первый вход с подтверждённой почтой. Для одной компании могут зарегистрироваться несколько человек. После передачи компании другому менеджеру источники регистраций сохраняются.</p>
          <p>Начиная с заявки считаем кампании. Договор учитываем для каждой кампании, на которую он распространяется.</p>
          <p>Продажа — первая публикация. Повторный запуск её не увеличивает. В оплатах видны опубликованные кампании, по которым сотрудник подтвердил оплату.</p>
        </div>
      </CabinetDialog>}
    </section>
  </div>
}

function Client({row,open}:{row:SalesRow;open?:()=>void}) {
  return <>{open?<button className="sf-link" type="button" onClick={open}>{row.name || row.email}<ArrowRight size={15}/></button>:<strong>{row.name || row.email}</strong>}
    {row.inn && <small>ИНН {row.inn}</small>}
    {row.name && row.email && <small>{row.email}</small>}</>
}

function Records({data,view,busy,save,open}:{data:SalesReport;view:SalesView;busy:boolean;save:(body:object)=>void;open:(row:SalesRow)=>void}) {
  const [campaignId,setCampaignId] = useState('')
  const managers = data.team.filter(member=>member.role==='manager').map(({email})=>({label:email,value:email}))
  const manage = data.role!=='manager'
  return <><table className="crm-table" data-view={view}>
    <thead><tr><th>Клиент</th>
      {view==='clients'?<><th>Заявки</th><th>Продажи</th><th>Без оплаты</th></>:<><th>Кампания</th><th>Публикация</th><th>Оплата</th></>}
      {manage&&<th>Менеджер</th>}
    </tr></thead>
    <tbody>{data.items.map(row=>{
      const {campaign,manager,inn,email} = row
      return <tr key={campaign?.id || inn || email}>
        <td data-field="Клиент"><Client row={row} open={campaign?undefined:()=>{open(row)}}/></td>
        {campaign ? <>
          <td data-field="Кампания">{data.role==='admin'?<Link to={'/app/staff/'+encodeURIComponent(campaign.id)}>{campaign.title}</Link>
            : <button className="sf-link" type="button" aria-haspopup="dialog" onClick={()=>{setCampaignId(campaign.id)}}>
              {campaign.title || 'Открыть кампанию'}<ArrowRight size={15}/>
            </button>}
            <small>{campaignLabels[campaign.status]} · {date.format(campaign.submittedAt)}</small>
            <small>{campaign.signed?'Договор подписан':'Ждём подпись'}</small></td>
          <td data-field="Публикация">{campaign.publishedAt ? date.format(campaign.publishedAt) : '—'}</td>
          <td data-field="Оплата"><PaymentStatus paid={campaign.paid} publishedAt={campaign.publishedAt}/></td>
          {manage&&<td data-field="Менеджер">{manager||'Не назначен'}</td>}
        </> : <>
          <td data-field="Заявки">{row.campaigns}</td>
          <td data-field="Продажи">{row.sales}</td>
          <td data-field="Без оплаты">{row.unpaid}</td>
          {manage && <td data-field="Менеджер"><EditField key={manager} current={manager??''} label={'Менеджер · '+(inn||email)}
            options={manager && managers.some(item=>item.value===manager) ? managers : [{value:manager??'',label:manager||'Не назначен'},...managers]}
            disabled={busy} save={value=>{save({manager:value,...(inn?{inn}:{email})})}}/></td>}
        </>}
      </tr>
    })}</tbody>
  </table>
    {campaignId && <SalesCampaign id={campaignId} close={()=>{setCampaignId('')}}/>}
  </>
}

export default function SalesCabinet() {
  const {email,role} = useMvpSession()
  const [params,setParams] = useSearchParams()
  const selected = params.get('view')
  const view:SalesView = selected==='campaigns' || selected==='unpaid' ? selected : 'clients'
  const location = useLocation()
  const focus = useRef<'list'|'title'|null>(null)
  const state = location.state as {client?:{name:string;key:string};stage?:Stage;cabinetSearch?:string}|null
  const client = state?.client, stage = state?.stage
  const [manager,setManager] = useState(''), [branch,setBranch] = useState('')
  const [search,setSearch] = useState(state?.cabinetSearch ?? ''), [q,setQ] = useState(search)
  const [page,setPage] = useState(1)
  const assign = useSalesUpdate('assign')
  const overview = useRef<HTMLElement>(null)
  const filter = {manager,branch,view,q,page,client:client?.key,stage}
  const report = useQuery({
    queryKey:['sales',email,role,filter], retry:false, gcTime:0, refetchInterval:30_000,
    queryFn:({signal})=>mvpRequest<SalesReport>('/sales',filter,email,signal),
  })
  const data = report.error ? undefined : report.data
  const canManage = data && data.role!=='manager'
  useEffect(()=>{
    if (data && data.role!==role) void queryClient.invalidateQueries({queryKey:sessionKey})
  },[data,role])
  useEffect(()=>{
    if (!data || !focus.current) return
    const target = document.getElementById('sales-'+focus.current)
    focus.current = null
    target?.focus({preventScroll:true})
    target?.scrollIntoView({block:'start'})
  },[data,location.key])
  function show(next:SalesView,options:{client?:typeof client;stage?:Stage;term?:string}={}) {
    const {term='',...state} = options
    focus.current = client?.key!==state.client?.key?'title':'list'
    setParams(next==='clients'?{}:{view:next},{state})
    setPage(1)
    setSearch(term)
    setQ(term)
    assign.reset()
  }
  const tabs = [
    ['clients','Клиенты',data?.totals.clients],['campaigns','Кампании',data?.totals.campaigns],
    ['unpaid','Без оплаты',data?.totals.unpaid],
  ] as const
  const pages = data ? Math.ceil(data.total/data.pageSize) : 0
  const title = client ? (data?.totals.clients ? client.name : 'Клиент') : role==='manager'?'Мои продажи':'Продажи'
  const region = data?.role==='manager' && data.team[0]?.branch
  return <AccountCabinet logout={<LogoutButton/>} onSalesSearch={term=>{show('clients',{term})}}>
    <div className="crm-page-heading sales-intro">
      <div>
        {client && <button type="button" className="sf-link" onClick={()=>{show('clients')}}><ArrowLeft size={16}/>Все клиенты</button>}
        <h1 id="sales-title" tabIndex={-1}>{title}</h1>
        {!client && <p>{role==='manager'?'Мои клиенты'+(region?' · '+region:''):manager==='unassigned'?'Без менеджера':manager||branch||'Все клиенты команды'}</p>}
      </div>
      {!client && role==='manager' && data?.referral && <Referral code={data.referral}/>}
      {canManage && !client && <div className="sales-filters">
        {role==='lead' && <button className="bl-btn sales-analytics" type="button" onClick={()=>{
          overview.current?.scrollIntoView({block:'start'})
          overview.current?.focus({preventScroll:true})
        }}><ChartNoAxesCombined size={17}/>Аналитика филиала</button>}
        <Select className="crm-filter-select" aria-label="Филиал" value={branch} onChange={event=>{setBranch(event.target.value);setManager('');setPage(1)}}>
          <option value="">Все филиалы</option>{salesRegions.map(region=><option key={region}>{region}</option>)}
        </Select>
        <Select className="crm-filter-select" aria-label="Ответственный" value={manager} onChange={event=>{setManager(event.target.value);setPage(1)}}>
          <option value="">Все менеджеры</option>
          {!branch && <option value="unassigned">Без менеджера</option>}
          {data.team.filter(member=>!branch || member.branch===branch).map(member=><option key={member.email}>{member.email}</option>)}
        </Select>
      </div>}
    </div>
    {data && (!client || !!data.totals.clients) && <Funnel totals={data.totals} client={!!client} open={stage=>{show('campaigns',{client,stage})}} unpaid={()=>{show('unpaid',{client})}}/>}
    {assign.isSuccess && <p role="status">Менеджер назначен.</p>}
    {assign.isError && <p role="alert">{errorMessage(assign.error)}</p>}
    {report.isPending && <p role="status">Загружаем продажи…</p>}
    {report.error && <div role="alert">{errorMessage(report.error)} <button className="bl-btn bl-btn--s" onClick={()=>{show('clients');setManager('');setBranch('');void report.refetch()}}>Обновить</button></div>}
    {data && client && !data.totals.clients && <p role="status">Клиент недоступен. Вернитесь к списку клиентов.</p>}
    {data && (!client || !!data.totals.clients) && <div className="sf-queue">
      <nav className="sf-tabs" aria-label="Разделы продаж">{tabs.map(([id,label,n])=>id==='clients'&&client ? null :
        <button type="button" key={id} aria-pressed={view===id} onClick={()=>{show(id,{client})}}>{label} <span>{n}</span></button>)}</nav>
      <section className="crm-card sales-list" id="sales-list" tabIndex={-1}>
        <div className="crm-table-title">
          <h2>{stage?stageNames[stage]:view==='clients'?'Клиенты':view==='campaigns'?'Кампании':'Неоплаченные кампании'}</h2>
          <form className="crm-searchfield" onSubmit={event=>{event.preventDefault();setPage(1);setQ(search.trim())}}>
            <input aria-label="Поиск" placeholder={client?'Название кампании':'Компания, ИНН или почта'} maxLength={100} type="search" value={search}
              onChange={event=>{setSearch(event.target.value);if(!event.target.value){setQ('');setPage(1)}}}/>
            <button type="submit" aria-label="Найти"><Search size={20}/></button>
          </form>
        </div>
        {data.items.length ? <Records data={data} view={view} save={assign.mutate} busy={assign.isPending} open={row=>{show('campaigns',{client:{key:row.inn||row.email,name:row.name||row.email}})}}/> :
          <p className="crm-muted sales-note">{q||stage?'По этим условиям ничего не найдено.':view==='unpaid'?'Все опубликованные кампании оплачены.':view==='campaigns'?'Пока нет заявок.':canManage?'Пока нет клиентов.':'Когда клиент зарегистрируется по вашей ссылке, он появится здесь.'}</p>}
        {(pages>1||page>1)&&<footer className="crm-pagination"><button aria-label="Предыдущая страница" className="crm-icon" disabled={page===1} onClick={()=>{setPage(page-1)}}><ArrowLeft size={16}/></button>
          <span>{page} из {pages}</span>
          <button aria-label="Следующая страница" className="crm-icon" disabled={page>=pages} onClick={()=>{setPage(page+1)}}><ArrowRight size={16}/></button></footer>}
      </section>
    </div>}
    {role==='lead' && !client && <section className="ca-anchor partner-stats ca-report sales-overview" ref={overview} tabIndex={-1} aria-label="Аналитика филиала">
      <BranchOverview/>
    </section>}
  </AccountCabinet>
}
