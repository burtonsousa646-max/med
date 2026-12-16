import { useState } from 'react'
import { ChartColumn, ChartLine, Info, RotateCcw } from 'lucide-react'
import type { BoardCard } from '../../shared/cabinet-dashboard'
import { Select } from '../ui'
import { CabinetTrend } from './CabinetTrend'
import { TimeScale } from './StatisticsCharts'
import { number, type Selection } from './partner-statistics'
import { priorRange, rangeLabel, seriesFor, steps, type Step } from './staff-analytics'

export function StaffDynamics({current,previous,range,endAt}:{current:BoardCard[];previous:BoardCard[]|null;range:Selection;endAt:number}){
  const [metric,setMetric]=useState<Step>('received')
  const [bars,setBars]=useState(false)
  const [start,end]=range
  const hourly=start===end
  const size=hourly?new Date(endAt+3*3_600_000).getUTCHours()+1:end-start+1
  const [zoom,setZoom]=useState<{start:number;end:number;bounds:Selection}|null>(null)
  const bounds=zoom&&zoom.start===start&&zoom.end===end&&zoom.bounds[1]<size?zoom.bounds:null
  const setBounds=(value:Selection|null)=>{ setZoom(value?{start,end,bounds:value}:null) }
  const slots=seriesFor(current,metric,range,size)
  const prior=priorRange(range)
  const before=previous?seriesFor(previous,metric,prior,size):null
  const [from,to]=bounds??[0,size-1]
  const points=slots.slice(from,to+1).map(({value,label},i)=>({
    date:label,current:value,priorDate:before?.[from+i].label,previous:before?.[from+i].value,
  }))
  const label=steps.find(s=>s.id===metric)?.label??'Получены'
  const series=[{key:'current' as const,label,color:'var(--ps-blue)'}]
  const comparison={key:'previous' as const,label:'Ранее',color:'var(--ps-previous)',dashed:true}
  const total=points.reduce((sum,p)=>sum+p.current,0)
  return <section className="crm-card ps-trend" aria-label="Динамика кампаний">
    <div className="ps-head"><h2>Поступление кампаний</h2><div className="ps-tools">
      <Select aria-label="Этап на графике" value={metric} onChange={event=>{
        const choice=steps.find(item=>item.id===event.target.value)
        if(choice)setMetric(choice.id)
      }}>{steps.map(step=><option key={step.id} value={step.id}>{step.label}</option>)}</Select>
      <div className="ps-switch">
        <button aria-pressed={!bars} aria-label="Линия" onClick={()=> { setBars(false) }}><ChartLine size={17}/></button>
        <button aria-pressed={bars} aria-label="Столбцы на графике" onClick={()=> { setBars(true) }}><ChartColumn size={17}/></button>
      </div>
    </div></div>
    <div className="ps-legend"><span>{rangeLabel(range)}</span>{previous&&<span>{rangeLabel(prior)}</span>}
      {bounds&&<button onClick={()=> { setBounds(null) }}><RotateCcw size={14}/>Весь период</button>}
    </div>
    <CabinetTrend key={range.join('-')} points={points} kind={bars?'bar':'line'} label={hourly?'Час поступления кампаний':'День поступления кампаний'}
      shaded series={previous?[...series,comparison]:series}/>
    {slots.length>1&&<TimeScale current={{slots,from,to}} values={slots.map(s=>s.value)} setBounds={setBounds}/>}
    <p className="ps-note"><Info size={15}/><span>За интервал на графике · <strong>{number.format(total)}</strong>. Кампании сгруппированы по {hourly?'часу':'дате'} поступления, МСК.{metric!=='received'&&' Этап учитываем, даже если его прошли позже.'}</span></p>
  </section>
}
