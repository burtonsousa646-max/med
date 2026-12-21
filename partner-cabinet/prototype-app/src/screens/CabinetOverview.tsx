import { useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { CalendarDays, Globe, MapPin, Monitor, Store } from 'lucide-react'
import { channelLabels, dayDate, dayMs, moscowDay, type BoardCard, type Channel, type DashboardOverview } from '../../shared/cabinet-dashboard'
import { marketPeriod } from '../../shared/market-period'
import { Select } from '../ui'
import { CabinetEvents } from './AccountCabinet'
import { CabinetTrend } from './CabinetTrend'
import { PeriodDialog } from './StatisticsDialogs'
import { StaffFunnel } from './StaffFunnel'
import { StaffDynamics } from './StaffDynamics'
import { campaignsIn, channelOf, priorRange, rangeLabel } from './staff-analytics'
import { dayLabel, number, timeLabel, type Selection } from './partner-statistics'
import './partner-statistics.css'
import './staff-analytics.css'

const channels=Object.keys(channelLabels) as Channel[]
const shortMonth=new Intl.DateTimeFormat('ru-RU',{month:'short',timeZone:'UTC'})
const periods=[['1','Сегодня','со вчерашним днём'],['7','7 дней','с прошлыми 7 днями'],['30','30 дней','с прошлыми 30 днями']] as const

export function OverviewPeriod({period,apply,compare,setCompare,today,range,children}:{
  period:string;apply:(value:string)=>void;compare:boolean;setCompare:(value:boolean)=>void
  today:number;range:Selection;children?:ReactNode
}) {
  const [calendar,setCalendar]=useState(false)
  const quick=periods.find(([days])=>period==='days='+days)
  return <>
    <div className="ps-filterbar">
      <div className="ps-period" role="group" aria-label="Период обзора">
        {periods.map(([days,label])=><button key={days} aria-pressed={quick?.[0]===days}
          onClick={()=> { apply('days='+days) }}>{label}</button>)}
        <button aria-pressed={!quick} aria-label="Свой период" aria-haspopup="dialog" onClick={()=> { setCalendar(true) }}>
          <CalendarDays size={16}/>{quick?'Свой период':rangeLabel(range)}
        </button>
      </div>
      {children}
      <button className="ps-compare" role="switch" aria-checked={compare} onClick={()=> { setCompare(!compare) }}>
        <i/>Сравнить {quick?.[2]??'с прошлым периодом'}
      </button>
    </div>
    {calendar&&<PeriodDialog today={today} initial={range} apply={apply} close={()=> { setCalendar(false) }}/>}
  </>
}

export function OverviewLoading() {
  return <div className="crm-load" role="status" aria-busy="true"><span>Загружаем сводку…</span><div className="crm-metrics">{[1,2,3,4].map(i=><i key={i}/>)}</div><i/></div>
}

export function CabinetOverview({data,board}:{data?:DashboardOverview;board?:BoardCard[]}) {
  const location=useLocation()
  const state:unknown=location.state
  const returning=state&&typeof state==='object'&&'staffReport' in state&&typeof state.staffReport==='string'?state.staffReport:''
  const saved=new URLSearchParams(returning)
  const [period,apply]=useState(saved.get('period')??'days=7')
  const [compare,setCompare]=useState(saved.get('compare')!=='0')
  const [relative,setRelative]=useState(saved.get('relative')==='1')
  const [channel,setChannel]=useState(()=>channelOf(saved.get('channel')))
  const [bucket,setBucket]=useState('week')
  const [source,setSource]=useState<Channel|null>(null), [hoverSource,setHoverSource]=useState<Channel|null>(null)
  const ready=!!data && !!board
  useEffect(()=>{
    if(!ready || location.hash!=='#analytics')return
    const frame=requestAnimationFrame(()=>document.getElementById('analytics')?.scrollIntoView({block:'start'}))
    return ()=>{cancelAnimationFrame(frame)}
  },[location.hash,ready])
  // Сохраняем выбранный период и канал при загрузке другого филиала.
  if(!data)return <OverviewLoading/>
  if(!board)return null
  const highlighted=hoverSource??source
  const query=new URLSearchParams(period)
  query.set('compare',compare?'1':'0')
  const clock=Date.now()
  const intervals=marketPeriod(query,moscowDay(clock)===data.today?clock:data.today*dayMs)
  const selected=intervals?.current
  const range:Selection=selected?[moscowDay(selected.startAt),moscowDay(selected.endAt)]:[data.today-6,data.today]
  const prior=priorRange(range)
  const report=new URLSearchParams({period,channel,compare:compare?'1':'0',relative:relative?'1':'0'}).toString()
  const current=campaignsIn(board,range,channel)
  const before=intervals?.previous
  const previous=before?campaignsIn(board,prior,channel).filter(row=>row.submittedAt<=before.endAt):null
  const cutoff=before&&range[1]===data.today?' до '+timeLabel(before.endAt)+' МСК':''
  const all=board.filter(r=>r.kind==='campaign')
  const active=channel?campaignsIn(all,range,''):current
  const total=active.length
  const logins=data.funnel?.filter(row=>row.status==='authorization'&&row.day>=range[0]&&row.day<=range[1]).reduce((sum,row)=>sum+row.count,0)??0
  const contracts=board.filter(row=>row.kind==='contract'&&moscowDay(row.submittedAt)>=range[0]&&moscowDay(row.submittedAt)<=range[1]).length
  const buckets=bucket==='week'?7:bucket==='month'?6:12
  const bars=Array.from({length:buckets},(_,i)=>{
    const now=dayDate(data.today), step=bucket==='month'?5:1
    let end=data.today-(buckets-1-i)*step, begin=end-step+1
    if(bucket==='year'){
      const startMonth=Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-(buckets-1-i),1)/86400000
      begin=startMonth;end=Math.min(data.today,Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-(buckets-1-i)+1,1)/86400000-1)
    }
    const value=all.filter(row=>moscowDay(row.submittedAt)>=begin && moscowDay(row.submittedAt)<=end).length
    return {current:value,tickLabel:bucket==='year'?shortMonth.format(dayDate(begin)):dayLabel(begin),date:dayLabel(begin)+(end!==begin?' – '+dayLabel(end):'')}
  })
  const sourceCounts=channels.map(c=>current.filter(row=>row.channel===c).length)
  const segments=sourceCounts.map((n,i)=>({
    length:total?100*n/total:0,
    offset:total?-100*sourceCounts.slice(0,i).reduce((a,b)=>a+b,0)/total:0,
  }))
  return <section className="partner-stats ca-report" aria-label="Аналитика кампаний">
    <h2 className="ca-title">Аналитика кампаний</h2>
    <OverviewPeriod period={period} apply={apply} compare={compare} setCompare={setCompare} today={data.today} range={range}>
      <div className="ps-filters">
        <Select leadingIcon={<Store size={17}/>} aria-label="Канал кампаний" value={channel}
          onChange={event=> { setChannel(channelOf(event.target.value)) }}>
          <option value="">Все каналы</option>{channels.map(c=><option key={c} value={c}>{channelLabels[c]}</option>)}
        </Select>
      </div>
    </OverviewPeriod>
    <StaffFunnel relative={relative} setRelative={setRelative} current={current} previous={previous} dates={rangeLabel(range)} priorDates={rangeLabel(prior)+cutoff} report={report}/>
    {(current.length>0 || !!previous?.length)&&<StaffDynamics current={current} previous={previous} range={range} endAt={selected?.endAt??clock}/>}
    <details className="crm-more"><summary>Подробная аналитика</summary><div className="ca-other">
        <span>Первые входы партнёров <b>{range[0]<data.today-365?'—':number.format(logins)}</b></span>
        <span>Договоры без кампании <b>{number.format(contracts)}</b></span>
        <small>{rangeLabel(range)} · Все каналы</small>
      </div>
      <div className="crm-detail-grid">
      <section className="crm-card"><h2>Место покупки</h2><p>{rangeLabel(range)} · Все каналы</p>
        <div className="crm-source-ring">
          <svg viewBox="0 0 100 100" role="group" aria-label="Распределение по месту покупки">
            <circle cx="50" cy="50" r="42" fill="none" stroke="var(--crm-bg)" strokeWidth="12"/>
            {segments.map(({length,offset},i)=>length>0&&<circle key={channels[i]} cx="50" cy="50" r="42" pathLength="100"
              fill="none" stroke={`var(--ca-source-${i})`} strokeWidth="12" strokeDasharray={`${length} ${100 - length}`}
              strokeDashoffset={offset} transform="rotate(-90 50 50)" onPointerEnter={()=> { setHoverSource(channels[i]); }}
              onPointerLeave={()=> { setHoverSource(null); }} onClick={()=> { setSource(source===channels[i]?null:channels[i]); }}>
              <title>{channelLabels[channels[i]]} · {sourceCounts[i]}</title></circle>)}
          </svg><div aria-live="polite"><b>{highlighted?sourceCounts[channels.indexOf(highlighted)]:total}</b><small>{highlighted?channelLabels[highlighted]:'Всего'}</small></div></div>
        <div className="crm-source-list">{channels.map((c,i)=>{
          const Icon=[Globe,Store,MapPin][i]
          return <button key={c} aria-pressed={source===c} onFocus={()=> { setHoverSource(c); }} onBlur={()=> { setHoverSource(null); }} onPointerEnter={()=> { setHoverSource(c); }} onPointerLeave={()=> { setHoverSource(null); }} onClick={()=> { setSource(source===c?null:c); }} title={`${channelLabels[c]} · ${sourceCounts[i]}`}><i style={{background:`var(--ca-source-${i})`}}/><Icon size={16}/><span>{channelLabels[c]}</span><b>{sourceCounts[i]}</b></button>
        })}</div></section>
      <section className="crm-card"><h2>Поступления за длительный период</h2><p>Все каналы</p><Select className="crm-select" aria-label="Группировка поступлений" value={bucket} onChange={e=> { setBucket(e.target.value); }}><option value="week">Последние 7 дней</option><option value="month">Последние 30 дней</option><option value="year">Последние 12 месяцев</option></Select>
        {bars.some(point=>point.current>0) ? <CabinetTrend key={bucket} points={bars} series={[{key:'current',label:'Кампании',color:"var(--ps-blue)"}]} kind="bar" label="Период поступления кампаний"/> :
          <p className="crm-chart-empty">За этот период кампаний ещё нет</p>}</section>
    </div></details>
  </section>
}

export function RecentEvents({data,staff,onOpen}:{data:Pick<DashboardOverview,'recent'>;staff:boolean;onOpen?:(id:string)=>void}){
  return <section className="crm-card" aria-label="Последние события"><div className="crm-card-head"><div><h2>Последние события</h2><p>Недавно полученные кампании</p></div><Monitor className="crm-corner"/></div><CabinetEvents items={data.recent} staff={staff} onOpen={onOpen}/></section>
}
