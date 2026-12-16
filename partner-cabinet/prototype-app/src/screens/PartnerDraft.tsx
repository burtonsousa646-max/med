import { designs, type MvpSession } from '../../shared/mvp-promo'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { queryClient } from '../api'
import { jsonObject } from '../../shared/json-data'
import { setupSteps, validDraftPromo, type DraftSummary, type PartnerDraft, type SavedPartnerDraft } from '../../shared/partner-campaign-draft'
import { draftKey, mvpRequest, errorMessage, useMvpSession } from './MvpSession'
import { clearBackup, localDraftRows, syncBackup } from './partner-draft-backup'

export { localDraft, recoverDraft } from './partner-draft-backup'

export function readDraft(session: MvpSession) {
  try {
    const stored = jsonObject(JSON.parse(sessionStorage.getItem(draftKey(session)) ?? 'null'))
    const legacy = jsonObject(JSON.parse(sessionStorage.getItem('mvp-me') ?? 'null'))
    const sameCompany = typeof legacy?.email === 'string' && legacy.email.toLowerCase() === session.email && legacy.inn === session.profile?.inn
    const promo: unknown = stored?.promo ?? (sameCompany && JSON.parse(sessionStorage.getItem('mvp-promo-draft') ?? 'null'))
    if (!validDraftPromo(promo)) return null
    const attempted = stored?.attempted === true
    if (!attempted) {
      promo.design = 'plain'
      delete promo.fee
      delete promo.check
      delete promo.via
    } else {
      // A retry from an older tab must match the originally submitted design.
      promo.design ??= designs[0].file
    }
    if (promo.usePhoto === false) delete promo.photo
    delete promo.usePhoto
    return {
      key: typeof stored?.key === 'string' && stored.key ? stored.key : crypto.randomUUID(),
      adReviewed: typeof stored?.adReviewed === 'boolean' ? stored.adReviewed : attempted || stored?.step === 3,
      step: stored?.step === 2 || stored?.step === 3 ? stored.step : 1,
      attempted,
      promo: { ...promo, addresses: promo.addresses ?? [''] },
    }
  } catch { return null }
}

const listKey=(email:string)=>['partner-drafts',email]
export const draftUrl=(id:string)=>'/app/campaigns/new?draft='+encodeURIComponent(id)

export function useDraftSave(email:string,id:string,data:PartnerDraft,initial:SavedPartnerDraft|null,pristine:boolean) {
  const session=useMvpSession()
  const [status,setStatus]=useState(pristine?'':'Сохраняем…'),[conflict,setConflict]=useState(false)
  const store=useRef<{
    session:MvpSession; version:number; saved:string; latest:string; lock:Promise<number>|null
    conflict:boolean; done:boolean; failed:boolean; backedUp:boolean
  } | null>(null)
  const state = store.current ??= {
    session,version:initial?.version??0,
    saved:initial && !('offline' in initial) ? JSON.stringify(initial.data) : pristine ? JSON.stringify(data) : '',
    latest:JSON.stringify(data), lock:null, conflict:false, done:false, failed:false, backedUp:false,
  }
  const dirty=()=>!state.done && (state.lock!==null || state.latest!==state.saved)
  function confirmLeave() {
    if(!dirty() || (!state.failed && state.backedUp))return true
    if(state.conflict || !state.backedUp)return window.confirm('Изменения не сохранены. Если выйти сейчас, они пропадут. Выйти из редактора?')
    return window.confirm('Черновик доступен только в этой вкладке в разделе «Мои кампании». Выйти из редактора?')
  }
  function flush():Promise<number> {
    if(state.conflict)return Promise.reject(new Error('Откройте сохранённую версию.'))
    if(state.lock)return state.lock
    if(state.done || state.latest===state.saved){
      state.failed=false
      setStatus(state.version?'Сохранено':'')
      return Promise.resolve(state.version)
    }
    setStatus('Сохраняем…')
    state.lock=(async()=>{
      try {
        while(!state.done && state.saved!==state.latest) {
          const snapshot=state.latest
          const next=JSON.parse(snapshot) as PartnerDraft
          const previous=state.saved && JSON.parse(state.saved) as PartnerDraft
          const file=next.contractInput?.attachment
          const keepAttachment=!!(file && previous && previous.contractInput?.attachment?.base64===file.base64 && previous.contractInput.attachment.name===file.name && previous.contractInput.attachment.type===file.type)
          if(keepAttachment && next.contractInput)delete next.contractInput.attachment
          const result=await mvpRequest<{version:number}>('/drafts/'+id,{version:state.version,data:next,keepAttachment},email)
          state.saved=snapshot;state.version=result.version
          state.backedUp=syncBackup(state.session,id,state)
        }
        state.failed=false
        setStatus('Сохранено')
        void queryClient.invalidateQueries({queryKey:listKey(email)})
        return state.version
      } catch(e) {
        state.failed=true
        if((e as {status?:number}).status===409){state.conflict=true;setConflict(true)}
        if(!state.conflict && state.saved===state.latest){
          // Запрос ушёл до отката. Без ответа сервера нельзя подтвердить версию.
          if(state.version)state.saved=''
          state.backedUp=syncBackup(state.session,id,state)
          if(!state.version){setStatus('');throw e}
        }
        const reason=e instanceof TypeError?'Нет связи с сервером.':errorMessage(e)
        setStatus(state.conflict ? reason : reason + (state.backedUp?' Изменения остались только в этой вкладке.':' Не закрывайте страницу и повторите сохранение.'))
        throw e
      } finally {state.lock=null}
    })()
    return state.lock
  }
  useLayoutEffect(()=>{
    if(state.done)return
    state.session=session
    state.latest=JSON.stringify(data)
    state.backedUp=syncBackup(session,id,state,!!state.lock)
    if(state.conflict)return
    if(!dirty()){
      state.failed=false
      setStatus(state.version?'Сохранено':'')
      return
    }
    setStatus('Сохраняем…')
    const timer=setTimeout(()=>{void flush().catch(()=>{})},300)
    return ()=> { clearTimeout(timer); }
  },[data,session.profile?.inn])
  useEffect(()=>{
    const persist=()=>{if(!state.done && !state.conflict && state.saved!==state.latest)void flush().catch(()=>{})}
    const hide=()=>{if(document.visibilityState==='hidden')persist()}
    const warn=(event:BeforeUnloadEvent)=>{if(dirty())event.preventDefault()}
    document.addEventListener('visibilitychange',hide)
    window.addEventListener('beforeunload',warn)
    window.addEventListener('online',persist)
    return ()=>{
      document.removeEventListener('visibilitychange',hide)
      window.removeEventListener('beforeunload',warn)
      window.removeEventListener('online',persist)
      persist()
    }
  },[id,email])
  function finish() {
    state.done=true
    clearBackup(email,id)
    void queryClient.invalidateQueries({queryKey:listKey(email)})
  }
  return {status,conflict,flush,confirmLeave,finish,reload(){finish();location.reload()}}
}

export function usePartnerDrafts(enabled=true) {
  const session=useMvpSession(), email=session.email
  const drafts=useQuery({enabled,queryKey:[...listKey(email),session.profile?.inn??''],queryFn:()=>mvpRequest<DraftSummary[]>('/drafts',undefined,email),staleTime:0,refetchInterval:15_000})

  const legacy=useMemo(()=>readDraft(session),[email,session.profile?.inn])
  const local=useMemo(()=>enabled?localDraftRows(session):[],[enabled,email,session.profile?.inn,drafts.dataUpdatedAt])
  const rows=[...local,...(drafts.data??[]).filter(row=>!local.some(copy=>copy.id===row.id))]
  if(legacy && !rows.some(r=>r.id===legacy.key))rows.push({id:legacy.key,step:[3,1,2][legacy.step-1]??1,code:legacy.promo.code,title:legacy.promo.cond,updatedAt:0})
  return {drafts,rows}
}

export function PartnerDrafts({drafts,rows,highlight=false}:ReturnType<typeof usePartnerDrafts> & {highlight?:boolean}) {
  if(!rows.length && drafts.isPending)return <p role="status">Загружаем черновики…</p>
  const error=drafts.isError && <p role="alert">Не удалось загрузить черновики с сервера. <button className="bl-btn" onClick={()=>void drafts.refetch()}>Повторить</button></p>
  if(!rows.length)return error
  return <section className="crm-card partner-drafts"><h2>черновики</h2>{error}{rows.map(d=><article key={d.id}>
    <div><strong>{d.title||d.code||'Промокод на покупку'}</strong><p>{d.code && d.title ? d.code+' · ':''}{setupSteps[d.step-1]} · {!d.updatedAt?'изменения только в этой вкладке':new Date(d.updatedAt).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</p></div>
    <Link className={highlight?'bl-btn bl-btn--primary':'bl-btn'} to={draftUrl(d.id)} aria-label={'Продолжить черновик '+(d.code||d.title)}>Продолжить</Link>
  </article>)}</section>
}
