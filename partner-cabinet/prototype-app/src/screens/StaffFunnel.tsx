import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { ArrowRight, ChevronRight, CircleHelp, Info } from 'lucide-react'
import type { BoardCard } from '../../shared/cabinet-dashboard'
import { CabinetDialog } from './AccountCabinet'
import { staffReturnState } from './staff-flow'
import { hasReached, intakeDuration, intakeStats, percent, stateOf, states, steps, type Step, type CurrentState } from './staff-analytics'
import { number } from './partner-statistics'

type Breakdown={step:Step}|{status:CurrentState}|{pending:true}
type Drill=(view:Breakdown)=>void
type Group={relative:boolean;setRelative:(value:boolean)=>void;current:BoardCard[];previous:BoardCard[]|null;dates:string;priorDates:string;report:string}

function Campaigns({filter,current,dates,report,close}:Group&{filter:Breakdown;close:()=>void}){
  const location=useLocation()
  const origin={...staffReturnState(location),staffReport:report}
  const title='step' in filter?steps.find(item=>item.id===filter.step)?.title:'status' in filter?states.find(s=>s.id===filter.status)?.label:'Ещё не опубликованы'
  const rows=current.filter(row=>'step' in filter?hasReached(row,filter.step):'status' in filter?stateOf(row)===filter.status:!hasReached(row,'published'))
  return <CabinetDialog title={title??'Кампании'} close={close}>
    <p className="ca-list-meta">{dates} · Всего {number.format(rows.length)}</p>
    <ul className="ca-list">{rows.map(row=><li key={row.id}>
      <Link to={'/app/staff/'+encodeURIComponent(row.id)} state={origin}>
        <strong>{row.name}</strong><span>{row.title}</span>
        <small>{[row.code,states.find(state=>state.id===stateOf(row))?.label].filter(Boolean).join(' · ')}</small>
        <ChevronRight size={17} aria-hidden="true"/>
      </Link>
    </li>)}</ul>
    {!rows.length&&<p>В этом списке больше нет кампаний.</p>}
  </CabinetDialog>
}

// У каждого шага толщина в центре пропорциональна его доле. Границы соседних участков совпадают.
function ribbon(heights:number[],index:number) {
  const size=heights[index]
  const before=index===0?size:heights[index-1]
  const after=index===heights.length-1?size:heights[index+1]
  const left=size?(before+size)/2:0, right=after?(after+size)/2:0
  return `M0 ${50-left} C12 ${50-size} 24 ${50-size} 50 ${50-size} S88 ${50-size} 100 ${50-right}
    V${50+right} C88 ${50+size} 76 ${50+size} 50 ${50+size} S12 ${50+size} 0 ${50+left}Z`
}

type FunnelItem = {id:string;label:string;count:number;before?:number;rate?:string;open?:()=>void}

export function FunnelStages({items,dialog=false}:{items:FunnelItem[];dialog?:boolean}) {
  const max=Math.max(1,...items.map(item=>item.count))
  const heights=items.map(item=>50*item.count/max)
  return <div className="ca-stages" style={{gridTemplateColumns:'repeat('+String(items.length)+',minmax(0,1fr))'}}>{items.map(({id,label,count,before,open,rate},i)=>{
      const diff=count-(before??0)
      return <button key={id} type="button" disabled={!count || !open} className="ca-stage" data-step={id} aria-haspopup={dialog?'dialog':undefined}
        onClick={open}>
        <span className="ca-label">{label}<ChevronRight size={14} aria-hidden="true"/></span>
        <span className="ca-value"><strong>{number.format(count)}</strong> <span>{rate}</span></span>
        <i className="ca-mobile-bar" aria-hidden="true"><i style={{width:String(heights[i]*2)+'%'}}/></i>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={ribbon(heights,i)}/></svg>
        {before!==undefined&&<span className="ca-was">Было {number.format(before)}{diff!==0&&<b data-sign={Math.sign(diff)}>{diff>0?'+':''}{number.format(diff)}</b>}</span>}
      </button>
    })}</div>
}

function Funnel({current,previous,dates,priorDates,open,relative,setRelative}:Group&{open:Drill}){
  const [help,setHelp]=useState(false)
  const counts=steps.map(s=>current.filter(row=>hasReached(row,s.id)).length)
  const total=counts[0], published=counts[3]
  const unposted=total-published
  return <section className="crm-card ca-funnel" aria-label="Воронка публикации">
    <div className="ps-head">
      <div className="ca-name"><h2>Воронка публикации</h2>
        <button className="ca-help" aria-label="Как считаем воронку" aria-haspopup="dialog" onClick={()=> { setHelp(true) }}><CircleHelp size={17}/></button>
      </div>
      <div className="ps-switch" role="group" aria-label="Расчёт конверсии">
        <button aria-pressed={!relative} onClick={()=> { setRelative(false) }}>От всех</button>
        <button aria-pressed={relative} onClick={()=> { setRelative(true) }}>От предыдущего этапа</button>
      </div>
    </div>
    <p className="ca-dates">Поступили {dates}{previous&&<> · Ранее {priorDates}</>}</p>
    <FunnelStages dialog items={steps.map(({id,label},i)=>({
      id,label,count:counts[i],before:previous?.filter(row=>hasReached(row,id)).length,
      rate:percent(counts[i],relative&&i?counts[i-1]:total),open:()=>{open({step:id})},
    }))}/>
    <div className="ca-outcome">
      <span>Опубликовано <strong>{number.format(published)} из {number.format(total)} · {percent(published,total)}</strong></span>
      {unposted>0&&<button aria-haspopup="dialog" onClick={()=> { open({pending:true}) }}>Без публикации · {number.format(unposted)} <ArrowRight size={16}/></button>}
    </div>
    {help&&<CabinetDialog title="Как считаем воронку" variant="command" close={()=> { setHelp(false) }}>
      <div className="ca-method">
        <p>Берём кампании, которые поступили за выбранный период по московскому времени. В каждом столбце считаем кампанию один раз.</p>
        <p><strong>С договором.</strong> Подпись подтверждена или партнёр принял оферту. Повторно использованный договор тоже учитываем.</p>
        <p><strong>Проверены.</strong> Сотрудник проверил предложение и указал erid.</p>
        <p><strong>Опубликованы.</strong> Предложение хотя бы раз появлялось на витрине. После паузы или переноса в архив пройденные этапы сохраняются.</p>
        <p>Толщина графика показывает долю от всех поступивших кампаний. Переключатель меняет базу расчёта процентов. «Было» показывает количество за предыдущий период той же длины. Если в отчёт входит сегодня, сравниваем данные до одного и того же времени по Москве.</p>
      </div>
    </CabinetDialog>}
  </section>
}

function Statuses({current,open}:{current:BoardCard[];open:Drill}){
  const total=current.length
  const parts=states.map(state=>({...state,count:current.filter(c=>stateOf(c)===state.id).length}))
  const [hover,setHover]=useState<CurrentState|null>(null)
  const selected=parts.find(item=>item.id===hover)
  return <section className="crm-card ps-actions ca-status" aria-label="Текущие статусы">
    <h2>Где кампании сейчас</h2>
    <button className="ps-ring" aria-label="Все полученные кампании" aria-haspopup="dialog" onClick={()=> { open({step:'received'}) }}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="52" stroke="var(--crm-bg)"/>
        {parts.map(({id,count,color},i)=>{
          const length=count/total*100
          const offset=parts.slice(0,i).reduce((sum,p)=>sum+p.count,0)/total*100
          return count>0&&<circle key={id} cx="60" cy="60" r="52" pathLength={100}
            stroke={color} strokeDasharray={String(count===total?100:length*.988)+' 100'} strokeDashoffset={-offset}
            opacity={hover && hover!==id ? .28 : 1} transform="rotate(-90 60 60)"/>
        })}
      </svg>
      <strong>{number.format(selected?.count??total)}</strong><small>{selected?.label??'всего кампаний'}</small>
    </button>
    <div>{parts.map(({id,label,count,color})=><button key={id} disabled={!count} className="ps-action"
      onPointerEnter={()=> { if(count)setHover(id) }} onPointerLeave={()=> { setHover(null) }}
      onFocus={()=> { setHover(id) }} onBlur={()=> { setHover(null) }} aria-haspopup="dialog"
      onClick={()=> { open({status:id}) }}>
      <i style={{backgroundColor:color}}/><span>{label}</span><strong>{number.format(count)}</strong><small>{percent(count,total)}</small>
    </button>)}</div>
  </section>
}

function Intake({current,previous,dates,priorDates}:Group){
  const counts=intakeStats(current)
  const prior=previous && intakeStats(previous)
  const formatCount=(count:number|null)=>count===null ? 'Нет данных' : number.format(count)
  return <section className="crm-card ca-intake" aria-label="До модерации">
    <h2>До модерации</h2>
    <p className="ca-dates">Поступили {dates}{prior&&<> · Ранее {priorDates}</>}</p>
    <dl className="ca-intake-metrics">
      {([
        ['received','Получены'],
        ['uploaded','Загрузили подписанный договор'],
        ['reachedReview','Дошли до модерации'],
      ] as const).map(([key,label])=><div key={key}>
        <dt>{label}</dt>
        <dd><strong>{formatCount(counts[key])}</strong>
          {prior&&<small>Ранее · {formatCount(prior[key])}</small>}
        </dd>
      </div>)}
    </dl>
    <h3>Медианное время по кампаниям с известными датами</h3>
    <dl className="ca-intake-metrics ca-intake-times">
      {([
        ['partner','От приёма до первой загрузки'],
        ['manager','От первой загрузки до подтверждения менеджером'],
      ] as const).map(([key,label])=><div key={key}>
        <dt>{label}</dt>
        <dd><strong>{intakeDuration(counts[key].value)}</strong>
          {counts[key].count>0&&<small>Кампаний · {number.format(counts[key].count)}</small>}
          {prior&&<small>Ранее · {intakeDuration(prior[key].value)}
            {prior[key].count>0&&<> · Кампаний {number.format(prior[key].count)}</>}
          </small>}
        </dd>
      </div>)}
    </dl>
  </section>
}

export function StaffFunnel(props:Group){
  const [filter,open]=useState<Breakdown|null>(null)
  if(!props.current.length)return <section className="crm-card ca-none" aria-label="Воронка публикации" role="status">
    <Info size={20}/><div><h2>За этот период кампаний нет</h2><p>Выберите другой период или канал.
      {props.previous&&<> За предыдущий период поступило кампаний — {number.format(props.previous.length)}.</>}</p></div>
  </section>
  return <div className="ps-grid ca-panels">
    <Funnel {...props} open={open}/>
    <Statuses current={props.current} open={open}/>
    <Intake {...props}/>
    {filter&&<Campaigns {...props} filter={filter} close={()=> { open(null) }}/>}
  </div>
}
