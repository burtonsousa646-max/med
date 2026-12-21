import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ChartColumn, ChartLine, Info } from 'lucide-react'
import { Link } from 'react-router'
import { dayMs, moscowDay } from '../../shared/cabinet-dashboard'
import type { SalesBranchOverview } from '../../shared/sales'
import { OverviewLoading, OverviewPeriod, RecentEvents } from './CabinetOverview'
import { CabinetTrend } from './CabinetTrend'
import { errorMessage, mvpRequest, useMvpSession } from './MvpSession'
import { SalesCampaign } from './SalesCampaign'
import { dayLabel, number, spanLabel, timeLabel } from './partner-statistics'

const metrics = [
  ['companies','Новые компании','Поступление новых компаний'],
  ['campaigns','Заявки','Поступление кампаний'],
  ['sales','Публикации','Опубликованные кампании'],
  ['paid','Оплаты','Оплаченные кампании'],
] as const
type Metric = typeof metrics[number][0]
type WindowData = SalesBranchOverview['current']
const dates = (w:WindowData)=>spanLabel(moscowDay(w.startAt),moscowDay(w.endAt))
const total = (w:WindowData,key:Metric)=>w.series.reduce((sum,row)=>sum+row[key],0)
function slotLabel(w:WindowData,index:number) {
  const time = w.startAt+index*w.step
  return w.step===dayMs ? dayLabel(moscowDay(time)) : timeLabel(time)
}

export function BranchOverview() {
  const {email} = useMvpSession()
  const [period,apply] = useState('days=7')
  const [compare,setCompare] = useState(true)
  const [metric,setMetric] = useState<Metric>('companies')
  const [bars,setBars] = useState(false)
  const [campaign,setCampaign] = useState('')
  const report = useQuery({
    queryKey:['sales',email,'overview',period,compare], retry:false, gcTime:0, refetchInterval:30_000,
    placeholderData:keepPreviousData,
    queryFn:({signal})=>mvpRequest<SalesBranchOverview>('/sales/overview?'+period+'&compare='+(compare?'1':'0'),undefined,email,signal),
  })
  if (report.isPending) return <OverviewLoading/>
  if (report.error) return <div role="alert" className="crm-feedback">{errorMessage(report.error)} <button type="button" className="bl-btn" onClick={()=>void report.refetch()}>Повторить</button></div>
  const {branch,today,current,previous} = report.data
  if (!branch) return <div className="crm-card">
    <h2>Аналитика филиала</h2>
    <p className="crm-muted">Чтобы увидеть статистику, выберите свой филиал в разделе <Link className="sf-link" to="/app/staff/team">«Сотрудники»</Link>.</p>
  </div>
  const [,label,title] = metrics.find(([key])=>key===metric) ?? metrics[0]
  const points = current.series.map((row,index)=>({
    current:row[metric],date:slotLabel(current,index),
    ...(previous && {previous:previous.series[index][metric],priorDate:slotLabel(previous,index)}),
  }))
  const currentLine = {key:'current' as const,label,color:'var(--ps-blue)'}
  return <>
    <h2 className="ca-title">Аналитика филиала · {branch}</h2>
    <OverviewPeriod period={period} apply={apply} compare={compare} setCompare={setCompare} today={today}
      range={[moscowDay(current.startAt),moscowDay(current.endAt)]}/>
    <section className="ps-metrics" aria-label="Показатели филиала" aria-busy={report.isFetching}>
      {metrics.map(([key,name])=>{
        const count=total(current,key)
        const change=previous ? count-total(previous,key) : null
        return <button key={key} type="button" aria-pressed={metric===key} onClick={()=>{setMetric(key)}}>
          <span>{name}</span><div><strong>{number.format(count)}</strong>
            {change!==null && <small data-sign={Math.sign(change)}>{change>0?'+':''}{number.format(change)}</small>}
          </div>
        </button>
      })}
    </section>
    <div className="crm-chartgrid">
      <section className="crm-card ps-trend" aria-label={title}>
        <div className="ps-head"><h2>{title}</h2>
          <div className="ps-switch">
            <button type="button" aria-pressed={!bars} aria-label="Линия" onClick={()=>{setBars(false)}}><ChartLine size={17}/></button>
            <button type="button" aria-pressed={bars} aria-label="Столбцы на графике" onClick={()=>{setBars(true)}}><ChartColumn size={17}/></button>
          </div>
        </div>
        <div className="ps-legend"><span>{dates(current)}</span>{previous && <span>{dates(previous)}</span>}</div>
        <CabinetTrend key={period+metric} points={points} kind={bars?'bar':'line'} label={title} shaded
          series={previous?[currentLine,{key:'previous',label:'Ранее',color:'var(--ps-previous)',dashed:true}]:[currentLine]}/>
        <p className="ps-note"><Info size={15}/><span>{metric==='companies'?'Каждый ИНН учитываем один раз, когда компания впервые указала реквизиты.':
          metric==='campaigns'?'Считаем каждую заявку по дате поступления.':'Учитываем заявки по дате поступления, даже если этот этап прошли позже.'} Время московское.</span></p>
      </section>
      <RecentEvents data={report.data} staff onOpen={setCampaign}/>
    </div>
    {campaign && <SalesCampaign id={campaign} close={()=>{setCampaign('')}}/>}
  </>
}
