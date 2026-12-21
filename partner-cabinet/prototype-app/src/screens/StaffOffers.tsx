import { useEffect, useState, type ReactNode } from 'react'
import { Select } from '../ui'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowUpRight, Search } from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { isCatalogSort, marketGroups, type CatalogRecord, type CatalogPage, type CatalogFields, type CatalogSort } from '../../shared/market-catalog'
import { staffPreviewPath } from '../../shared/market'
import type { SalesSelection } from '../../shared/sales'
import { queryClient } from '../api'
import { SalesCells, SalesFilters, SalesHeaders, salesSortOptions } from './SalesFilters'
import { StaffError } from './staff-request'
import { useUnsavedChanges } from './staff-guard'

type Request = <T>(path:string, options?:{body?:object;signal?:AbortSignal})=>Promise<T>
const path='/app/staff/offers'
const catalog='/app/staff?catalog=1'
const pageSize=40
type CatalogFilters = SalesSelection & {q:string;status:string;offset:number;sort:CatalogSort}
function catalogFilters(value:unknown):CatalogFilters|null {
  if(!value || typeof value!=='object' || !('q' in value) || !('status' in value) || !('offset' in value))return null
  const {q,status,offset}=value
  const sort='sort' in value && isCatalogSort(value.sort) ? value.sort : ''
  const branch='branch' in value && typeof value.branch==='string' ? value.branch : ''
  const lead='lead' in value && typeof value.lead==='string' ? value.lead : ''
  const manager='manager' in value && typeof value.manager==='string' ? value.manager : ''
  return typeof q==='string' && typeof status==='string' && typeof offset==='number' && Number.isSafeInteger(offset) && offset>=0 ? {q,status,offset,sort,branch,lead,manager} : null
}
const emptyFilters:CatalogFilters={q:'',status:'',offset:0,sort:'',branch:'',lead:'',manager:''}
const statuses={published:'На витрине',unpublished:'Не опубликовано',expired:'Срок истёк'}
const labels={brand:'Бренд',benefit:'Выгода или заголовок',condition:'Краткое условие',description:'Описание'}
const hints={brand:'Название, по которому клиенты узнают компанию.',benefit:'Что получит клиент. Например, скидку 20% на первый заказ.',condition:'Главное ограничение, которое видно сразу.',description:'Подробные условия получения и использования предложения.'}
const limits={brand:180,benefit:300,condition:700,description:12000}
const drafts=new Map<string,CatalogFields>()
export const clearStaffDrafts=()=> { drafts.clear(); }
const fieldsChanged=(fields:CatalogFields,original:CatalogFields) =>
  (Object.keys(original) as (keyof CatalogFields)[]).some(key=>fields[key]!==original[key])

type OfferPreview=(fields:CatalogFields)=>ReactNode
function Editor({item,email,request,saved,reload,onExpired,preview}:{preview?:OfferPreview;item:CatalogRecord;email:string;request:Request;saved:(item:CatalogRecord)=>void;reload:()=>Promise<CatalogRecord>;onExpired:()=>void}) {
  const [version,setVersion]=useState(item.version)
  const draftKey=JSON.stringify([email,item.key,version])
  const [original,setOriginal]=useState(item.fields), [fields,setFields]=useState(()=>drafts.get(draftKey) ?? item.fields)
  const [message,setMessage]=useState(''), [error,setError]=useState(''), [conflict,setConflict]=useState(false), [busy,setBusy]=useState(false)
  const changed=fieldsChanged(fields,original)
  const valid=!!fields.brand.trim() && !!fields.benefit.trim()
  useUnsavedChanges(changed)
  function update(key:keyof CatalogFields,value:string) {
    const next={...fields,[key]:value}
    if(fieldsChanged(next,original))drafts.set(draftKey,next)
    else drafts.delete(draftKey)
    setFields(next);setMessage('');setError('')
  }
  function restore(next:CatalogRecord) {
    if(drafts.get(draftKey)===fields)drafts.delete(draftKey)
    setVersion(next.version);setOriginal(next.fields);setFields(next.fields);setConflict(false)
  }
  async function save() {
    if(busy || !changed || !valid || conflict)return
    setBusy(true);setError('');setMessage('')
    try {
      const next=await request<CatalogRecord>('/offers/'+encodeURIComponent(item.key),{body:{fields,version}})
      restore(next);saved(next);setMessage('Изменения сохранены')
    } catch(err) {
      if(err instanceof StaffError && err.status===401) onExpired()
      else {
        setConflict(err instanceof StaffError && err.status===409)
        setError(err instanceof Error ? err.message : 'Не удалось сохранить предложение')
      }
    } finally{setBusy(false)}
  }
  async function loadSaved() {
    if(changed && !window.confirm('Загрузить сохранённую версию? Несохранённые правки будут удалены.'))return
    setBusy(true)
    try {
      restore(await reload());setError('')
    } catch {setError('Не удалось загрузить сохранённую версию')}
    finally {setBusy(false)}
  }
  const saveLabel=item.status==='published'?'Сохранить изменения на витрине':'Сохранить черновик'
  return <><section className="bl-section pad staff-panel staff-catalog-editor"><div className="page-title staff-page-title">
    <div><h2 className="bl-h2">{original.brand}</h2><p className="bl-caption">{item.origin==='beeline' ? 'Подарки и акции билайна' : 'Партнёрская кампания'} · <span className="crm-status" data-status={item.status}>{statuses[item.status]}</span></p></div>
    {item.publicId && <Link className="bl-btn" to={staffPreviewPath(item.publicId)} state={{fromStaff:true}}>Открыть на витрине<ArrowUpRight size={16} aria-hidden="true"/></Link>}</div>
    <form className="bl-stack staff-form" aria-busy={busy} onSubmit={event=>{event.preventDefault();void save()}}>
      <fieldset className="staff-offer-fields" disabled={busy}>
        {(Object.keys(limits) as (keyof typeof limits)[]).map(key=><div className="bl-field" key={key}>
          <label htmlFor={'staff-offer-'+key}>{labels[key]}{(key==='brand'||key==='benefit')&&<span aria-hidden="true"> *</span>}</label>
          {key==='description' || key==='condition' ? <textarea id={'staff-offer-'+key} className="bl-input" rows={key==='description' ? 5 : 2} maxLength={limits[key]} value={fields[key]} onChange={e=> { update(key,e.target.value); }} aria-describedby={'staff-offer-hint-'+key}/>
            : <input id={'staff-offer-'+key} required className="bl-input" maxLength={limits[key]} value={fields[key]} onChange={e=> { update(key,e.target.value); }} aria-describedby={'staff-offer-hint-'+key}/>}
          <div className="staff-field-meta"><small id={'staff-offer-hint-'+key}>{hints[key]}</small><small aria-hidden="true">{fields[key].length} / {limits[key]}</small></div>
        </div>)}
        <div className="bl-field"><label htmlFor="staff-offer-group">Категория</label><Select id="staff-offer-group" value={fields.group} onChange={e=> { update('group',e.target.value); }}>
          {Object.entries(marketGroups).map(([id,label])=><option key={id} value={id}>{label}</option>)}</Select></div>
      </fieldset>
      {error && <p className="bl-notice bl-notice--error" role="alert">{error}</p>}
      {(conflict || error) && <div className="bl-notice staff-retry">
        <span>Загрузка заменит текущие поля. Если правки ещё нужны, скопируйте их перед загрузкой.</span>
        <button className="bl-btn bl-btn--s" type="button" disabled={busy} onClick={()=>void loadSaved()}>Загрузить сохранённую версию</button>
      </div>}
      <div className="bl-row staff-form-actions"><button className="bl-btn bl-btn--primary" disabled={busy || !changed || !valid || conflict}>{busy ? 'Сохраняем…' : saveLabel}</button>
        {changed && !conflict && <button className="bl-btn" type="button" disabled={busy} onClick={()=>{drafts.delete(draftKey);setFields(original);setError('')}}>Отменить правки</button>}
      </div>
      {message && <p className="bl-notice bl-notice--success" role="status">{message}</p>}
    </form>
  </section>{preview?.(fields)}</>
}
export function StaffOffers({offerKey,email,request,admin=false,embedded=false,onExpired,preview}:{preview?:OfferPreview;offerKey?:string;admin?:boolean;embedded?:boolean;email:string;request:Request;onExpired:()=>void}) {
  const location=useLocation(), navigate=useNavigate()
  const state:unknown=location.state
  const filters=state && typeof state==='object' && 'staffCatalogFilters' in state ? catalogFilters(state.staffCatalogFilters) ?? emptyFilters : emptyFilters
  const {q:query,status,offset}=filters
  const sort=admin ? filters.sort : ''
  const filtered=Boolean(query || status || (admin && (filters.branch || filters.lead || filters.manager)))
  function update(next:Partial<CatalogFilters>) {
    void navigate(catalog,{replace:true,preventScrollReset:true,state:{staffCatalogFilters:{...filters,offset:0,...next}}})
  }
  const key=['v4-staff',email,'offer',offerKey]
  const item=useQuery({queryKey:key,queryFn:({signal})=>request<CatalogRecord>('/offers/'+encodeURIComponent(offerKey ?? ''),{signal}),enabled:!!offerKey,gcTime:0,retry:false,refetchOnWindowFocus:false})
  const list=useQuery({queryKey:['v4-staff',email,'offers',admin,sort,filters],queryFn:({signal})=>admin
    ? request<CatalogPage>('/offers/search',{body:filters,signal})
    : request<CatalogPage>('/offers?'+new URLSearchParams({q:query,status,offset:String(offset)}).toString(),{signal}),
    enabled:!offerKey,gcTime:0,retry:false,
    placeholderData:(previous,last)=>last?.queryKey[1]===email && last.queryKey[3]===admin && last.queryKey[4]!==sort ? previous : undefined})
  const current=offerKey ? item : list
  const expired=current.error instanceof StaffError && current.error.status===401
  useEffect(()=>{if(expired)onExpired()},[expired,onExpired])
  if (!embedded && item.data?.origin==='partner' && offerKey) return <Navigate replace state={state} to={'/app/staff/'+encodeURIComponent(offerKey)+'?edit=1'}/>
  return <>
    {!embedded && <Link className="bl-btn staff-back" to={offerKey?catalog:'/app/staff'} state={offerKey?state:undefined}><ArrowLeft size={18} aria-hidden="true"/>{offerKey?'Все предложения':'Все кампании'}</Link>}
    {offerKey && !embedded && <h1 className="bl-display-l">Редактор предложения</h1>}
    {current.error && !expired && <div role="alert" className="bl-notice staff-retry">{current.error.message} <button type="button" className="bl-btn bl-btn--s" onClick={()=>void current.refetch()}>Повторить</button></div>}
    {offerKey && current.isPending && <p className="bl-secondary" role="status">Открываем предложение…</p>}
    {offerKey && item.data && <Editor preview={preview} key={JSON.stringify([email,offerKey])} request={request} item={item.data} email={email} onExpired={onExpired} reload={async()=>{
      const result=await item.refetch({throwOnError:true})
      if(!result.data)throw new Error('Не удалось загрузить сохранённую версию')
      return result.data
    }} saved={next=>{
      queryClient.setQueryData(key,next)
      for(const prefix of [['v4-staff',email,'offers'],['v4-staff',email,'submission',offerKey],['mvp-receipt'],['market'],['market-detail'],['market-search']]) void queryClient.invalidateQueries({queryKey:prefix})
    }}/>}
    {!offerKey && <><div className="staff-case-title"><h1 className="bl-display-l">Все предложения</h1>
      <p className="bl-secondary">Предложения партнёров и акции билайна</p></div>
      <section className="bl-section pad staff-panel staff-catalog" aria-label="Все предложения" aria-busy={list.isFetching}><div className="staff-catalog-filters">
        <label className="bl-field"><span>Найти предложение</span><span className="staff-search-field"><Search size={18} aria-hidden="true"/>
          <input type="search" className="bl-input" aria-label="Поиск предложений" placeholder="Бренд, заголовок или ID" maxLength={200} value={query} onChange={e=> { update({q:e.target.value}); }}/></span></label>
        <label className="bl-field"><span>Статус</span><Select aria-label="Статус" value={status} onChange={e=> { update({status:e.target.value}); }}>
          <option value="">Все статусы</option>{Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</Select></label>
        {admin && <SalesFilters email={email} filters={filters} update={update}/>}
        {admin && <label className="bl-field staff-catalog-order"><span>Сортировка</span>
          <Select aria-label="Сортировка" value={sort} onChange={e=>{if(isCatalogSort(e.target.value))update({sort:e.target.value})}}>
            <option value="">По дате публикации</option>
            {salesSortOptions}
          </Select></label>}
      </div>
      {(filtered || (offset>0 && list.data?.items.length===0)) && <div className="staff-panel-head">
        <span className="bl-secondary" role="status">{list.data && <>Найдено · {list.data.total}</>}</span>
        <button type="button" className="sf-link" onClick={()=>{update({...emptyFilters,sort})}}>Сбросить фильтры</button>
      </div>}
      {list.isPending && <p className="bl-secondary" role="status">Загружаем предложения…</p>}
      {list.data && <>{list.data.items.length ? <div className="bl-table-wrap"><table className="bl-table staff-catalog-table" role="table"><thead role="rowgroup"><tr role="row">
        <th role="columnheader" scope="col">Бренд и предложение</th><th role="columnheader" scope="col">Источник</th><th role="columnheader" scope="col">Категория</th>
        {admin && <SalesHeaders sort={sort} onSort={next=>{update({sort:next})}}/>}
        <th role="columnheader" scope="col">Статус</th></tr></thead>
        <tbody role="rowgroup">{list.data.items.map(row=><tr key={row.key} role="row"><td role="cell"><Link className="staff-row-link" state={{staffCatalogFilters:filters}} to={row.origin==='partner'?'/app/staff/'+encodeURIComponent(row.key)+'?edit=1':path+'/'+encodeURIComponent(row.key)}>{row.fields.brand}<span className="staff-subline">{row.fields.benefit}</span></Link></td>
          <td role="cell"><span className="staff-mobile-label" aria-hidden="true">Источник</span>{row.origin==='beeline' ? 'билайн' : 'Партнёр'}</td><td role="cell"><span className="staff-mobile-label" aria-hidden="true">Категория</span>{marketGroups[row.fields.group]}</td>
          {admin && <SalesCells row={row}/>}
          <td role="cell"><span className="staff-mobile-label" aria-hidden="true">Статус</span><span className="crm-status" data-status={row.status}>{statuses[row.status]}</span></td></tr>)}</tbody></table></div>
        : <div className="staff-catalog-empty"><Search size={22} aria-hidden="true"/><strong>Предложения не найдены</strong>{filtered && <p>Проверьте запрос или сбросьте фильтры.</p>}</div>}
        {!!list.data.items.length && <div className="bl-row staff-pagination"><span className="bl-caption" role="status">{offset+1}–{offset+list.data.items.length} из {list.data.total}</span>
          <div className="bl-row staff-form-actions">
            {offset>0 && <button type="button" className="bl-btn" onClick={()=> { update({offset:Math.max(0,offset-pageSize)}); }}>Назад</button>}
            {offset+pageSize<list.data.total && <button type="button" className="bl-btn" onClick={()=> { update({offset:offset+pageSize}); }}>Дальше</button>}
          </div></div>}</>}
      </section></>}
  </>
}
