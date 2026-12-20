import { dayMs, moscowDay, type BoardCard, type Channel } from '../../shared/cabinet-dashboard'
import { dayLabel, number, spanLabel, type Selection } from './partner-statistics'

export const steps = [
  { id: 'received', label: 'Получены', title: 'Полученные кампании' },
  { id: 'signed', label: 'С договором', title: 'Договор или оферта' },
  { id: 'verified', label: 'Проверены', title: 'Проверенные кампании' },
  { id: 'published', label: 'Опубликованы', title: 'Были на витрине' },
] as const
export type Step = typeof steps[number]['id']
export const states = [
  { id: 'contract', label: 'Договор', color: 'var(--ps-blue)' },
  { id: 'review', label: 'На модерации', color: 'var(--ps-violet)' },
  { id: 'awaiting_payment', label: 'Ждут оплаты', color: 'var(--ca-sky)' },
  { id: 'published', label: 'На витрине', color: 'var(--ps-teal)' },
  { id: 'stopped', label: 'На паузе', color: 'var(--ca-pause)' },
  { id: 'archived', label: 'В архиве', color: 'var(--crm-muted)' },
] as const
export type CurrentState = typeof states[number]['id']
export function stateOf(card:BoardCard):CurrentState {
  if(card.progress==='awaiting_payment')return 'awaiting_payment'
  if(card.progress==='signature'||card.progress==='signature_review')return 'contract'
  return card.status==='authorization'?'review':card.status
}

export const percent=(part:number,base:number)=>base ? number.format(Math.round(1000*part/base)/10)+'%' : '—'
export const channelOf=(value:string|null):Channel|''=>value==='online'||value==='places'||value==='unspecified'?value:''
export const rangeLabel=([first,last]:Selection)=>spanLabel(first,last)
export function priorRange([first,last]:Selection):Selection { return [first-(last-first+1),first-1] }

const level={received:0,signed:1,verified:2,published:3}
export function hasReached(card:BoardCard, step:Step){
  return step==='received' || (!!card.milestone && level[card.milestone]>=level[step])
}
export function campaignsIn(board:BoardCard[],[first,last]:Selection,channel:Channel|'') {
  return board.filter(card=>{
    if(card.kind!=='campaign'||(channel&&card.channel!==channel))return false
    const day=moscowDay(card.submittedAt)
    return day>=first&&day<=last
  })
}

function median(values:number[]) {
  if(!values.length)return {value:null,count:0}
  const sorted=values.toSorted((a,b)=>a-b)
  const middle=Math.floor(sorted.length/2)
  const value=sorted.length%2 ? sorted[middle] : (sorted[middle-1]+sorted[middle])/2
  return {value,count:sorted.length}
}

export function intakeStats(campaigns:BoardCard[]) {
  const rows=new Map(campaigns.map(campaign=>[campaign.id,campaign]))
  const partnerTimes:number[]=[]
  const managerTimes:number[]=[]
  let uploaded=0, reachedReview=0, complete=true
  for(const {intake,submittedAt} of rows.values()){
    if(!intake){complete=false;continue}
    if(intake.hasSignedCopy)uploaded++
    if(intake.reachedReview)reachedReview++
    const {firstUploadAt,confirmedAt}=intake
    if(firstUploadAt===null || !Number.isFinite(firstUploadAt) || !Number.isFinite(submittedAt) || firstUploadAt<submittedAt)continue
    partnerTimes.push(firstUploadAt-submittedAt)
    if(confirmedAt!==null && Number.isFinite(confirmedAt) && confirmedAt>=firstUploadAt)
      managerTimes.push(confirmedAt-firstUploadAt)
  }
  return {
    received:rows.size,uploaded:complete ? uploaded : null,reachedReview:complete ? reachedReview : null,
    partner:median(partnerTimes),manager:median(managerTimes),
  }
}

export function intakeDuration(ms:number|null) {
  if(ms===null)return 'Нет данных'
  if(ms>0 && ms<60_000)return 'Меньше минуты'
  const minutes=Math.floor(ms/60_000)
  const days=Math.floor(minutes/1440), hours=Math.floor(minutes%1440/60)
  if(days)return String(days)+' д'+(hours ? ' '+String(hours)+' ч' : '')
  if(hours)return String(hours)+' ч'+(minutes%60 ? ' '+String(minutes%60)+' мин' : '')
  return String(minutes)+' мин'
}

// День относится к поступлению кампании. Публикация могла произойти позже.
export function seriesFor(rows:BoardCard[],step:Step,[first,last]:Selection,slots:number) {
  const hour=dayMs/24
  const hourly=first===last
  const totals=Array<number>(slots).fill(0)
  for(const row of rows){
    if(!hasReached(row,step))continue
    const index=hourly?Math.floor((row.submittedAt+3*hour)/hour)%24:moscowDay(row.submittedAt)-first
    if(index>=0&&index<slots)totals[index]++
  }
  return totals.map((value,i)=>({value,label:hourly?String(i).padStart(2,'0')+':00':dayLabel(first+i)}))
}
