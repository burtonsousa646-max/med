import type { Location } from 'react-router'
import { attentionProgress, type BoardCard } from '../../shared/cabinet-dashboard'
import { isModerationComplete } from '../../shared/market'
import { promoDay } from '../../shared/mvp-promo'
import type { V4Submission } from '../../shared/v4-staff'
import type { SalesSelection } from '../../shared/sales'
import { jsonObject } from '../../shared/json-data'

export const tasksPath='/app/staff?view=tasks'
const actionable=attentionProgress(true)
export function isStaffTask(card:BoardCard) {
  return card.kind==='campaign' && actionable.includes(card.progress??card.status)
}

export function staffReadiness(value:V4Submission) {
  const {review,contract}=value
  const contractReady=contract ? !!contract.signedAt : !!value.offerAccepted
  const expired=!!value.offer.until && value.offer.until<promoDay()
  const blocker=expired ? 'Срок предложения истёк. Для нового периода партнёру нужно создать кампанию.'
    : !contractReady ? (contract?'Сначала подтвердите получение подписанного договора.':'Нет подтверждения договора или принятой оферты.')
    : !isModerationComplete(review) ? 'Сначала проверьте предложение и укажите erid.' : ''
  return {expired,contractReady,ready:!blocker,blocker}
}

export function salesFields(input?:unknown):SalesSelection {
  const {branch,lead,manager}=jsonObject(input) ?? {}
  return {branch:typeof branch==='string'?branch:'',lead:typeof lead==='string'?lead:'',manager:typeof manager==='string'?manager:''}
}

export function campaignSelection(state:unknown) {
  const selection=salesFields(jsonObject(state)?.campaignSales)
  return selection.branch || selection.lead || selection.manager ? selection : undefined
}

export function staffReturnState(location:Location) {
  const source:unknown=location.state
  const cabinetSearch=source && typeof source==='object' && 'cabinetSearch' in source && typeof source.cabinetSearch==='string' ? source.cabinetSearch : ''
  return {staffFrom:location.search,staffKey:location.key,cabinetSearch,campaignSales:campaignSelection(source)}
}

export function staffOrigin(state:unknown) {
  if(!state || typeof state!=='object' || !('staffFrom' in state) || typeof state.staffFrom!=='string')return null
  const params=new URLSearchParams(state.staffFrom)
  const tasks=params.get('view')==='tasks'
  const cabinetSearch='cabinetSearch' in state && typeof state.cabinetSearch==='string' ? state.cabinetSearch : ''
  const staffKey='staffKey' in state && typeof state.staffKey==='string' ? state.staffKey : ''
  const report='staffReport' in state && typeof state.staffReport==='string' ? state.staffReport : ''
  return {tasks,params,report,search:cabinetSearch,to:'/app/staff'+(params.size?'?'+params.toString():'')+(report?'#analytics':''),
    state:{cabinetSearch,restoreStaffKey:staffKey,staffReport:report,campaignSales:campaignSelection(state)}}
}
