import { useState } from 'react'
import { Link } from 'react-router'
import { ArrowUpRight, CircleCheck, CircleDashed, Clock3, Pause, Play, RotateCcw } from 'lucide-react'
import type { V4Submission } from '../../shared/v4-staff'
import { staffPreviewPath, type Review } from '../../shared/market'
import { analytics } from '../analytics'
import { queryClient } from '../api'
import { CabinetDialog } from './AccountCabinet'
import { staffReadiness } from './staff-flow'
import { StaffError, staffRequest } from './staff-request'
import { useUnsavedChanges } from './staff-guard'

type Operation='review'|'published'|'stopped'|'restore'
type Props={value:V4Submission;path:string;refresh:()=>Promise<unknown>;onExpired:()=>void;onSaved:(text:string)=>void}

export function StaffReview({value,path,refresh,onExpired,onSaved}:Props){
  const {review,status}=value
  const {expired,contractReady,ready,blocker}=staffReadiness(value)
  const [reviewed,setReviewed]=useState(review.reviewed)
  const [erid,setErid]=useState(review.erid)
  const [paid,setPaid]=useState(review.paid)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [conflict,setConflict]=useState(false)
  const [confirmation,setConfirmation]=useState<Operation|null>(null)
  const active=status==='published'
  const stopped=status==='stopped'
  const archived=status==='archived'
  const [editing,setEditing]=useState(false)
  const validErid=/^[A-Za-z0-9]{1,100}$/.test(erid.trim())
  const invalid=!!erid.trim() && !validErid
  const changed=reviewed!==review.reviewed || paid!==review.paid || erid.trim()!==review.erid
  const complete=reviewed && paid && validErid
  const publishing=!ready && complete && !expired && contractReady
  const withdrawing=active && !complete
  const needsPayment=review.reviewed && !!review.erid && !review.paid
  const paymentOnly=needsPayment && !editing && !stopped && !active
  const label=withdrawing?'Приостановить показ':publishing||paymentOnly?stopped?'Возобновить показ':'Опубликовать на витрине':'Сохранить проверку'
  const completed=Number(reviewed)+Number(paid)+Number(validErid)
  useUnsavedChanges(changed && !busy,'Выйти из карточки без сохранения проверки? Изменения будут потеряны.')

  async function save(op:Operation) {
    if(busy||conflict||expired)return
    if(op==='review' && (!contractReady||!changed||invalid))return
    if(op==='published'&&!ready)return
    setBusy(true);setError('');setConfirmation(null)
    try{
      const data=op==='review'?{reviewed,paid,erid:erid.trim()}:{status:op==='restore'?(contractReady?'review':'contract'):op}
      const saved=await staffRequest<{review:Review;changed:boolean;warning?:string}>(path+(op==='review'?'/review':'/stage'),{body:{...data,version:review.version}})
      if(saved.changed){
        if(op==='review')analytics.event('staff_review_saved')
        const live=saved.review.status==='published'
        if(live&&!active)analytics.event('staff_offer_published')
        if(!live&&active)analytics.event('staff_offer_withdrawn')
        const message=op==='restore'?'Кампания возвращена в работу.':live&&!active?'Предложение опубликовано.':!live&&active?'Показ приостановлен.':'Проверка сохранена.'
        onSaved([message,saved.warning].filter(Boolean).join(' '))
        for(const key of ['v4-staff','mvp-campaigns','mvp-receipt','market','market-detail','market-search']){
          void queryClient.invalidateQueries({queryKey:[key],predicate:q=>key!=='v4-staff'||q.queryKey[2]!=='submission'})
        }
      }
      await refresh()
    }catch(e){
      if(e instanceof StaffError&&e.status===401)onExpired()
      else {setConflict(e instanceof StaffError&&e.status===409);setError(e instanceof Error?e.message:'Не удалось сохранить изменения. Повторите попытку.')}
    }finally{setBusy(false)}
  }

  const showForm=(!active && !ready)||editing
  const title=expired?'Срок предложения истёк':archived?'Кампания в архиве':active?'Предложение на витрине':stopped?'Показ приостановлен':
    !contractReady?'Проверьте договор':ready?'Можно публиковать':needsPayment?'Подтвердите оплату':'Проверьте предложение'
  return <section className="bl-section pad staff-panel staff-review sf-review" id="staff-publication" aria-busy={busy}>
    <h2 className="bl-h3">{title}</h2>
    {expired?<p>Для нового периода партнёру нужно создать кампанию.</p>
    :archived?<><p>Предложение скрыто. Верните кампанию в работу, чтобы проверить условия перед публикацией.</p>
      <button className="sf-action" disabled={busy||conflict} onClick={()=>void save('restore')}><RotateCcw/>Вернуть в работу</button></>
    :!contractReady?<p>{blocker}</p>
    :<>
      {!active&&!stopped&&!ready&&!needsPayment&&<p className="sf-muted">Проверку можно сохранить до поступления оплаты.</p>}
      {stopped&&<p>{ready?'Все условия выполнены. После возобновления предложение снова появится на витрине.':blocker}</p>}
      {active&&<p className="sf-muted">Просмотр из этой карточки и ваши действия на витрине не попадут в статистику партнёра.</p>}
      {!showForm ? <>
        <dl className="staff-fields">
          <div><dt>Проверка</dt><dd>Пройдена</dd></div>
          <div><dt>erid</dt><dd>{review.erid}</dd></div>
          <div><dt>Оплата</dt><dd>Подтверждена</dd></div>
        </dl>
        <div className="sf-actions">
          {active&&review.publicId&&<Link className="sf-action sf-primary" to={staffPreviewPath(review.publicId)} state={{fromStaff:true}}>Открыть на витрине <ArrowUpRight/></Link>}
          {active?<button className="sf-action" disabled={busy||conflict} onClick={()=> { setConfirmation('stopped'); }}><Pause/>Приостановить показ</button>
            :<button className="sf-action sf-primary" disabled={busy||conflict} onClick={()=>void save('published')}><Play/>{stopped?'Возобновить показ':'Опубликовать на витрине'}</button>}
        </div>
        <button className="sf-link" disabled={busy} onClick={()=> { setEditing(true); }}>Изменить проверку</button>
      </>:<form className="staff-form bl-stack" onSubmit={e=>{e.preventDefault();if(withdrawing)setConfirmation('review');else void save('review')}}>
        <div className="sf-conditions">
          <span><CircleCheck/> {value.contract?'Договор подписан':'Оферта принята'}</span>
          <span><Clock3/>{value.offer.until?'До '+value.offer.until.split('-').reverse().join('.'):'Без ограничения срока'}</span>
        </div>
        <fieldset className="staff-offer-fields" disabled={busy||conflict}>
          <legend className="staff-review-legend">Проверка сотрудником <span>{completed} из 3</span></legend>
          {paymentOnly?<div className="sf-verified">
            <span>Предложение проверено</span><small>erid · {review.erid}</small>
            <button type="button" className="sf-link" disabled={busy} onClick={()=> { setEditing(true); }}>Изменить проверку</button>
          </div>:<>
          <label className="staff-check"><input type="checkbox" checked={reviewed} onChange={e=> { setReviewed(e.target.checked); }}/>
            <span>Предложение проверено<small>Текст и материалы соответствуют условиям акции.</small></span></label>
          <label className="bl-field">Идентификатор рекламы (erid)
            <input className="bl-input" value={erid} maxLength={100} spellCheck={false} autoCapitalize="none" autoComplete="off"
              aria-invalid={invalid} aria-describedby="staff-erid-hint" onChange={e=> { setErid(e.target.value); }}/>
            <small id="staff-erid-hint" className="staff-field-hint">{invalid?'Используйте только латинские буквы и цифры.':'Вставьте erid из кабинета оператора рекламных данных.'}</small>
          </label>
          </>}
          <label className="staff-check"><input type="checkbox" checked={paid} onChange={e=> { setPaid(e.target.checked); }}/>
            <span>Оплата подтверждена<small>Поставьте отметку после поступления оплаты.</small></span></label>
        </fieldset>
        {(!paymentOnly||paid)&&<p className="sf-tip">{complete?<CircleCheck/>:<CircleDashed/>}{withdrawing?'После сохранения предложение исчезнет с витрины.':publishing?'После публикации клиенты увидят предложение на витрине.':!reviewed?'Сверьте условия, срок акции и материалы.':!validErid?'Для публикации нужен корректный erid.':!paid?'Для публикации осталось подтвердить оплату.':'Все условия выполнены.'}</p>}
        <div className="sf-actions">
          <button type="submit" className="sf-action sf-primary" disabled={busy||!changed||invalid||conflict}>{busy?'Сохраняем…':label}</button>
          {editing&&<button type="button" className="sf-action" disabled={busy} onClick={()=>{setEditing(false);setErid(review.erid);setPaid(review.paid);setReviewed(review.reviewed);setError('')}}>Отменить правки</button>}
        </div>
      </form>}
    </>}
    {error&&<div role="alert" className="bl-notice bl-notice--error staff-retry">{error}
      {conflict&&<button className="bl-btn bl-btn--s" disabled={busy} onClick={()=>void refresh()}>Обновить кампанию</button>}</div>}
    {confirmation&&<CabinetDialog title="Приостановить показ?" variant="command" close={()=> { setConfirmation(null); }}>
      <p className="sf-confirm-name">{value.business.name}</p><p>{value.offer.title} · {value.offer.promo}</p>
      <p>Клиенты перестанут видеть предложение на витрине. Показ можно возобновить в карточке кампании.</p>
      <div className="sf-actions"><button className="sf-action" data-dialog-focus onClick={()=> { setConfirmation(null); }}>Отмена</button>
        <button className="sf-action sf-primary" onClick={()=>void save(confirmation)}>Приостановить показ</button></div>
    </CabinetDialog>}
  </section>
}
