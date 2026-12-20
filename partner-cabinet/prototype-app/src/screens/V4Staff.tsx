import { useCallback, useEffect, useRef, useState, type SubmitEvent, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Building2, CircleCheck, ChevronDown, Image as ImageIcon, ListChecks, Pencil, X, ArrowLeft, CheckCircle2, Download, FileText, LogOut, Plus } from 'lucide-react'
import { Link, Navigate, useLocation, useMatch, useNavigate, useParams, useSearchParams } from 'react-router'
import { offerTheme, normalizeBusinessWebsite } from '../../shared/campaign-business.ts'
import { audienceGroups } from '../../shared/campaign-draft.ts'
import { partnerDetailsRows, providedDetailsRows, type RegistryDetails } from '../../shared/partner-details.ts'
import { offerLayouts } from '../../shared/campaign-offer.ts'
import type { V4StaffMember, V4Submission } from '../../shared/v4-staff.ts'
import { analytics } from '../analytics'
import { campaignProgress } from '../../shared/cabinet-dashboard'
import { StaffReview } from './StaffReview'
import { staffReadiness, staffOrigin } from './staff-flow'
import { NextStaffTask, StaffTasks } from './StaffTasks'
import './staff-flow.css'
import { mvpRequest, useMvpSession, sessionKey } from './MvpSession'
import { queryClient } from '../api'
import { AccountCabinet, CampaignStatus } from './AccountCabinet'
import { partnerDemo } from './mvp-demo'
import { ContractDocument } from './CampaignContract'
import type { ContractRecord } from '../../shared/campaign-contract'
import { CampaignBoard } from './CampaignBoard'
import { StaffOffers, clearStaffDrafts } from './StaffOffers'
import { StaffLeaveMessage } from './staff-guard'
import { Select } from '../ui'
import { CampaignCreative } from './CampaignCreative'
import { MarketCardPreview } from './BenefitCard'
import type { CatalogFields } from '../../shared/market-catalog'
import { campaignMarketCard } from '../../shared/campaign-market'

import { base as staffBase, StaffError, staffRequest } from './staff-request'

const home = '/app/staff'
const catalogPath = home + '?catalog=1'
const queryKey = 'v4-staff'
const dateTime = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Moscow' })
const tones = { red: 'Красный', green: 'Зелёный', blue: 'Синий', violet: 'Фиолетовый', magenta: 'Розовый', teal: 'Бирюзовый', dark: 'Тёмный', light: 'Светлый' }

function errorText(error: unknown) {
  return error instanceof StaffError || (partnerDemo && error instanceof Error) ? error.message : 'Не удалось связаться с сервером. Попробуйте ещё раз'
}

function Retry({ error, retry }: { error: unknown; retry: () => void }) {
  return <div role="alert" className="bl-notice staff-retry">
    {errorText(error)} <button className="bl-btn bl-btn--s" type="button" onClick={retry}>Повторить</button>
  </div>
}

function Fields({ rows }: { rows: [string, ReactNode][] }) {
  return <dl className="staff-fields">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl>
}

function ContractDetails({ value }: { value: V4Submission }) {
  const session = useMvpSession()
  const lookup = useQuery({
    queryKey: [queryKey, session.email, 'registry', value.id],
    queryFn: ({ signal }) => staffRequest<RegistryDetails>('/submissions/' + encodeURIComponent(value.id) + '/registry', { signal, body: {} }),
    enabled: !value.registryDetails && !partnerDemo,
    retry: false, staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false,
  })
  const registry = value.registryDetails ?? lookup.data
  return <section className="bl-section pad staff-panel">
    <h2 className="bl-h3">Реквизиты для партнёрского договора</h2>
    {registry ? <Fields rows={partnerDetailsRows(value.business.inn, registry, value.partnerDetails)}/> : <>
      {partnerDemo ? <p className="bl-secondary">В демоверсии сведения из DaData недоступны.</p>
        : lookup.isFetching ? <p role="status" className="bl-secondary">Загружаем реквизиты из DaData…</p>
        : lookup.error && <Retry error={lookup.error} retry={() => void lookup.refetch()}/>}
      <Fields rows={providedDetailsRows(value.business.inn, null, value.partnerDetails)}/>
    </>}
  </section>
}

function SubmissionDetails({ email, id, onExpired }: { email: string; id: string; onExpired: () => void }) {
  const [params]=useSearchParams()
  const location=useLocation()
  const state:unknown=location.state
  const fromCatalog=state && typeof state==='object' && 'staffCatalogFilters' in state && !!state.staffCatalogFilters
  const editing=params.get('edit')==='1'
  const path = '/submissions/' + encodeURIComponent(id)
  const result = useQuery({
    queryKey: [queryKey, email, 'submission', id],
    queryFn: ({ signal }) => staffRequest<V4Submission>(path, { signal }),
    refetchInterval: query => query.state.data?.status==='contract' && !query.state.data.contract?.signedAt ? 15_000 : false,
    refetchOnWindowFocus:false,
    retry: false, gcTime: 0,
  })
  const expired = result.error instanceof StaffError && result.error.status === 401
  useEffect(() => { if (expired) onExpired() }, [expired, onExpired])
  const submission = result.data
  useEffect(() => { if (submission && !result.error) analytics.view('/app/staff/detail') }, [submission, result.error])
  const origin=staffOrigin(state)
  const [notice,setNotice]=useState('')
  const [contacts,setContacts]=useState(false)
  const {expired:outdated,contractReady}=submission?staffReadiness(submission):{expired:false,contractReady:false}
  const contractFirst=!!submission?.contract && !contractReady && !outdated && submission.status!=='archived'
  const contract= submission?.contract && <StaffContractPanel record={submission.contract} onChange={()=>{
    setNotice('Получение подписанного договора подтверждено. Теперь проверьте предложение.')
    void result.refetch()
    window.scrollTo(0,0)
  }}/>
  // Переход внутри карточки не должен заменять состояние исходной очереди в истории.
  function showSection(id:string) {
    if(id==='staff-information')setContacts(true)
    requestAnimationFrame(()=>{
      const target=document.getElementById(id)
      if(!target)return
      target.scrollIntoView({block:'start'})
      const focus=target.querySelector('summary')??target
      if(focus===target)target.tabIndex=-1
      focus.focus({preventScroll:true})
    })
  }
  const back=fromCatalog?'Реестр витрины':origin?.tasks?'К задачам':origin?.report?'К аналитике':origin&&(origin.search||origin.params.has('status')||origin.params.has('page')||origin.params.has('sort'))?'К результатам':'Все кампании'
  useEffect(()=>{window.scrollTo(0,0)},[editing,id])
  return <>
    <div className="sf-case-nav">
      <Link className="sf-back" to={fromCatalog?catalogPath:origin?.to??home} state={fromCatalog?state:origin?.state}><ArrowLeft size={17} aria-hidden="true"/>{back}</Link>
      {!editing && <NextStaffTask email={email} id={id}/>}
    </div>
    {result.isPending && <p role="status" className="bl-secondary">Открываем кампанию…</p>}
    {result.error && !expired && <Retry error={result.error} retry={() => void result.refetch()}/>}
    {submission && !result.error && <>
      <div className="staff-case-title sf-title">
        <h1 className="bl-display-l">{submission.business.name}</h1>
        <div className="staff-case-status" role="status"><CampaignStatus staff status={submission.status} progress={campaignProgress({
          status:submission.status, contract:submission.contract, approved:submission.review.reviewed && !!submission.review.erid, paid:submission.review.paid,
        })}/></div>
        <p>{submission.offer.title}{submission.offer.promo && <span className="sf-code">{submission.offer.promo}</span>}</p>
        <small>{submission.business.inn && 'ИНН '+submission.business.inn+' · '}Кампания получена <time dateTime={new Date(submission.submittedAt).toISOString()}>{dateTime.format(submission.submittedAt)}</time> МСК</small>
      </div>
      {notice && <div role="status" className="sf-success"><CircleCheck size={18}/>{notice}<button className="crm-icon" aria-label="Скрыть сообщение" onClick={()=> { setNotice(''); }}><X size={16}/></button></div>}
      {editing ? <>
        <Link className="sf-link" to="?" state={state}><ArrowLeft size={16}/>Закрыть редактор витрины</Link>
        <div className="sf-work sf-edit">
          <StaffOffers embedded offerKey={id} email={email} request={staffRequest} onExpired={onExpired}
            preview={submission.mvp?fields=><SubmissionCard value={submission} assetBase={staffBase+path} draft={fields}/>:undefined}/>
        </div>
      </> : <>
        <nav className="staff-case-links sf-nav" aria-label="Разделы кампании">
          <div className="sf-sections">
            {contractFirst&&<button onClick={()=> { showSection('staff-contract'); }}><FileText/>Договор</button>}
            <button onClick={()=> { showSection('staff-materials'); }}><ImageIcon/>Материалы кампании</button>
            {!contractFirst&&<button onClick={()=> { showSection('staff-publication'); }}><ListChecks/>Публикация</button>}
            {!contractFirst&&submission.contract&&<button onClick={()=> { showSection('staff-contract'); }}><FileText/>Договор</button>}
            <button onClick={()=> { showSection('staff-information'); }}><Building2/>Организация и аудитория</button>
          </div>
          <div className="sf-section-select">
            <Select aria-label="Перейти к разделу" value="" onChange={event=> { showSection(event.target.value); }}>
              <option value="" disabled>Разделы</option>
              {contractFirst&&<option value="staff-contract">Договор</option>}
              <option value="staff-materials">Материалы кампании</option>
              {!contractFirst&&<option value="staff-publication">Публикация</option>}
              {!contractFirst&&submission.contract&&<option value="staff-contract">Договор</option>}
              <option value="staff-information">Организация и аудитория</option>
            </Select>
          </div>
          {!outdated&&<Link state={state} to="?edit=1"><Pencil/><span>Редактировать<span className="sf-desktop"> на витрине</span></span></Link>}
        </nav>
        <div className={'sf-work'+(contractFirst?' sf-signature':['published','stopped','archived'].includes(submission.status)?' sf-controls-first':'')}>
          {contractFirst && contract}
          <SubmissionCard value={submission} assetBase={staffBase + path}/>
          {!contractFirst && <StaffReview key={id + ':' + String(submission.review.version)} value={submission} path={path}
            refresh={()=>result.refetch()} onExpired={onExpired} onSaved={message=>{setNotice(message);window.scrollTo(0,0)}}/>}
        </div>
        {!contractFirst && contract}
        <details className="sf-details crm-card" id="staff-information" open={contacts} onToggle={event=> { setContacts(event.currentTarget.open); }}>
          <summary><Building2 size={20}/>Организация и аудитория<ChevronDown size={18}/></summary>
          {contacts && <StaffInformation value={submission}/>}
        </details>
      </>}
    </>}
  </>
}

function SubmissionCard({ value, assetBase, draft }: { value: V4Submission; assetBase: string; draft?:CatalogFields }) {
  const { business, offer, offerImage, logoImage } = value
  const image = partnerDemo ? value.mvp?.photo?.src ?? '' : offerImage !== null ? assetBase + '/offer-image' : ''
  const logo = partnerDemo ? value.mvp?.logo?.src || '' : logoImage !== null ? assetBase + '/logo' : ''
  const theme = offerTheme(business.category)
  const illustration = !value.mvp && 'illustration' in theme && typeof theme.illustration==='string' ? import.meta.env.BASE_URL + 'img/near/' + theme.illustration + '.avif' : ''
  return (
      <section className="bl-section pad staff-panel staff-offer" id="staff-materials">
        <h2 className="bl-h3">{draft?'Предпросмотр на витрине':value.mvp?'На витрине «Лучшее рядом»':'Предложение'}</h2>
        {value.mvp ? <MarketCardPreview advertiser={value.contract?.company || business.name} offer={{...campaignMarketCard({
          id:value.id,name:value.contract?.company || business.name,offer,partner:value.mvp,image,logo,erid:value.review.erid,category:business.category,
          website:business.website,online:value.online,addresses:value.addresses}),...value.marketCopy,...(draft&&{catalog:{brand:draft.brand,benefit:draft.benefit,condition:draft.condition},description:draft.description,group:draft.group})}}/>
          : <CampaignCreative name={value.contract?.company || business.name} offer={offer} image={image} illustration={illustration} logo={logo} disabled={false}/>}
        {draft?<p className="sf-preview-text">{draft.description}</p>:<Fields rows={[
          ...(value.marketCopy?.description && value.marketCopy.description!==value.mvp?.terms ? [['Описание на витрине',value.marketCopy.description] as [string,string]] : []),
          ...(value.mvp?.check ? [['Средний чек', value.mvp.check + ' ₽'] as [string,string]] : []),
          ...(value.mvp?.fee ? [['Комиссия', value.mvp.fee + ' %'] as [string,string]] : []),
          ...(value.mvp?.via ? [['Передача заказов', value.mvp.via] as [string,string]] : []),
          ...(value.mvp?.redeemAt ? [['Где применить промокод', value.mvp.redeemAt] as [string,string]] : []),
          ...(value.mvp?.terms ? [['Условия акции', value.mvp.terms] as [string,string]] : []),
          ['Текст', offer.title], ['Скидка', offer.discount && offer.discount + '%'], ['Промокод', offer.promo],
          ['Действует до', offer.until && offer.until.split('-').reverse().join('.')], ['Акция 1 + 1', offer.gift ? 'Да' : 'Нет'],
          ...(!value.mvp ? [
            ['Макет', offer.layout ? offerLayouts[offer.layout] : 'Автоматически'], ['Цвет', offer.background ?? tones[offer.tone]],
            ['Увеличенный креатив', offer.zoom ? 'Да' : 'Нет'],
          ] as [string,string][] : []),
        ]}/>}
        {!draft && (image || logo) && <div className="staff-attachments bl-row">
          {image && <a className="bl-btn bl-btn--s" href={partnerDemo ? image : image + '?download=1'} title={offerImage ?? undefined} download={offerImage ?? true}><Download size={16} aria-hidden="true"/>Скачать фото</a>}
          {logo && <a className="bl-btn bl-btn--s" href={partnerDemo?logo:logo + '?download=1'} title={logoImage ?? undefined} download><Download size={16} aria-hidden="true"/>Скачать логотип</a>}
        </div>}
      </section>
  )
}

function StaffInformation({value}:{value:V4Submission}) {
  const {business,email}=value
  const site=normalizeBusinessWebsite(business.website)
  return <div className="sf-info-grid">
        <section className="bl-section pad staff-panel">
          <h2 className="bl-h3">Бизнес и контакты</h2>
          <Fields rows={[
            ['ИНН', business.inn], ['Сфера бизнеса', business.category],
            ['Представитель партнёра', value.contactName],
            ['Настройка', value.setupMode === 'quick' ? 'Быстрая' : value.setupMode === 'manual' ? 'Самостоятельная' : '—'],
            ['Телефон', business.phone && <a href={'tel:' + business.phone.replace(/[^+\d]/g, '')}>{business.phone}</a>],
            ['Почта', email ? <><a href={'mailto:' + email}>{email}</a> <span className="bl-tag bl-tag--success">Подтверждена</span></> : null],
            ['Сайт', site ? <a href={site} target="_blank" rel="noreferrer">{business.website}</a> : business.website],
            ...(value.mvpProfile?.addr ? [['Адрес при оформлении', value.mvpProfile.addr] as [string,string]] : []),
            ['Город бизнеса', business.city], ['Формат', value.online ? 'Только онлайн' : 'Точки продаж'],
            ['Адреса точек', value.addresses.some(Boolean) && <ul>{value.addresses.filter(Boolean).map((address, index) => <li key={index}>{address}</li>)}</ul>],
            ['Договор на размещение',value.contract?(value.contract.signedAt?'Подпись подтверждена':value.contract.signedCopyName?'Подписанный экземпляр на проверке':'Ожидаем подписанный экземпляр'):value.offerAccepted?'Оферта принята по прежнему порядку':'Нет отметки'],
          ]}/>
        </section>
        <ContractDetails value={value}/>
        <section className="bl-section pad staff-panel">
          <h2 className="bl-h3">Аудитория</h2>
          <Fields rows={[
            ...(value.mvp ? [['Настройка аудитории', value.mvp.mode === 'manual' ? 'Вручную' : 'Автоматически'] as [string,string]] : []),
            ['География', audienceGroups[0].choices[value.audience[0]]],
            ...(value.audience[0] === 0 && !value.online ? [['Радиус показа', 'Не задан'] as [string,string]] : []),
            ...(value.audience[0] === 1 ? [['Город показа', value.audienceCity ?? business.city] as [string, string]] : []),
            ...audienceGroups.slice(1).map((group, i): [string, string] => [group.title[0].toUpperCase() + group.title.slice(1), group.choices[value.audience[i + 1]]]),
            ['Пожелания', value.triggers],
          ]}/>
        </section>
  </div>
}

function StaffTeam({ adminEmail, onExpired }: { adminEmail: string; onExpired: () => void }) {
  const [input, setInput] = useState('')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const [added, setAdded] = useState('')
  const key = [queryKey, adminEmail, 'team']
  const result = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => staffRequest<{ members: V4StaffMember[] }>('/team', { signal }),
    retry: false, gcTime: 0,
  })
  const expired = result.error instanceof StaffError && result.error.status === 401
  useEffect(() => { if (expired) onExpired() }, [expired, onExpired])

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (adding) return
    setAdding(true); setError(''); setAdded('')
    try {
      const { member } = await staffRequest<{ member: V4StaffMember }>('/team', { body: { email: input.trim() } })
      setInput(''); setAdded(member.email)
      void result.refetch()
    } catch (failure) {
      if (failure instanceof StaffError && failure.status === 401) onExpired()
      else setError(errorText(failure))
    } finally { setAdding(false) }
  }

  return <>
    <div className="staff-case-title"><h1 className="bl-display-l">Сотрудники</h1><p className="bl-secondary">Рабочие адреса с доступом к кампаниям</p></div>
    <section className="bl-section pad staff-panel" aria-labelledby="staff-add-title">
      <h2 className="bl-h3" id="staff-add-title">Добавить сотрудника</h2>
      <form className="staff-member-form bl-row" onSubmit={event => void submit(event)}>
        <label className="bl-field"><span className="bl-field__label">Рабочая почта</span>
          <input className="bl-input" type="email" name="employeeEmail" autoComplete="off" placeholder="name@company.ru" aria-describedby="staff-member-hint" maxLength={254} required disabled={adding}
            value={input} onChange={event => { setInput(event.target.value); setError(''); setAdded('') }}/>
        </label>
        <button className="bl-btn bl-btn--primary" disabled={adding || !input.trim()}><Plus size={18} aria-hidden="true"/>{adding ? 'Добавляем…' : 'Добавить'}</button>
      </form>
      <p className="bl-caption staff-member-feedback" id="staff-member-hint">После добавления сотрудник сможет запросить код для входа на этот адрес.</p>
      {error && <p className="bl-notice bl-notice--error staff-member-feedback" role="alert">{error}</p>}
      {added && <p className="bl-notice bl-notice--success staff-member-feedback" role="status">Доступ добавлен для {added}. Сотрудник может войти по коду из письма.</p>}
    </section>
    <section className="bl-section pad staff-panel" aria-labelledby="staff-members-title">
      <h2 className="bl-h3" id="staff-members-title">У кого есть доступ</h2>
      {result.isPending && <p className="bl-secondary" role="status">Загружаем список…</p>}
      {result.error && !expired && <Retry error={result.error} retry={() => void result.refetch()}/>}
      {result.data && !result.error && <div className="bl-table-wrap"><table className="bl-table staff-members-table">
        <thead><tr><th scope="col">Рабочая почта</th><th scope="col">Роль</th><th scope="col">Добавлен, МСК</th></tr></thead>
        <tbody>{result.data.members.map(member => <tr key={member.email}>
          <td>{member.email}</td><td>{member.role === 'admin' ? 'Администратор' : 'Сотрудник'}</td>
          <td>{member.addedAt === null ? '—' : dateTime.format(member.addedAt)}</td>
        </tr>)}</tbody>
      </table></div>}
    </section>
  </>
}

function StaffContractPanel({record,onChange,standalone=false}:{record:ContractRecord;onChange:()=>void;standalone?:boolean}) {
  const Icon=record.signedAt?CheckCircle2:FileText
  const Heading=standalone?'h1':'h2'
  return <section className="bl-section pad staff-panel staff-contract" id="staff-contract">
    <div className="staff-panel-head"><Heading className={standalone?'bl-h2':'bl-h3'}>{standalone?record.company:record.signedAt?'Договор кампании':record.signedCopyName?'Проверьте подпись':'Ожидаем подпись партнёра'}</Heading>
      <span className="crm-status" data-status={record.signedAt?'published':'contract'}><Icon size={15} aria-hidden="true"/>{record.signedAt?'Подписан':record.signedCopyName?'Экземпляр загружен':'Ожидает подписи'}</span></div>
    <ContractDocument staff record={record} onChange={onChange}/>
  </section>
}

function StaffContract({email,id,onExpired}:{email:string;id:string;onExpired:()=>void}){
  const state:unknown=useLocation().state
  const origin=staffOrigin(state)
  const result=useQuery({queryKey:[queryKey,email,'contract',id],queryFn:({signal})=>staffRequest<ContractRecord>('/contracts/'+encodeURIComponent(id),{signal}),retry:false})
  const expired=result.error instanceof StaffError && result.error.status===401
  useEffect(()=>{if(expired)onExpired()},[expired,onExpired])
  if(result.data?.submissionId)return <Navigate to={home+'/'+encodeURIComponent(result.data.submissionId)} state={state} replace/>
  return <>
    <Link className="bl-btn staff-back" to={origin?.to??home} state={origin?.state}><ArrowLeft size={18} aria-hidden="true"/>Все кампании</Link>
    {result.isPending?<p role="status" className="bl-secondary">Открываем договор…</p>:result.error?(!expired&&<Retry error={result.error} retry={()=>void result.refetch()}/>):<StaffContractPanel standalone record={result.data} onChange={()=>void result.refetch()}/>}
  </>
}

export default function V4Staff() {
  const { id, offerKey, contractId } = useParams()
  const [params]=useSearchParams()
  const location=useLocation()
  const routeState:unknown=location.state
  const offersPage=!!useMatch('/app/staff/offers/:offerKey?')
  const session = useMvpSession(), nav = useNavigate()
  const leaveMessage=useRef('')
  const teamPage = id === 'team'
  const [error, setError] = useState<unknown>(null), [signingOut,setSigningOut] = useState(false)
  useEffect(() => {
    if (!id) analytics.view('/app/staff')
    else if (teamPage && session.role === 'admin') analytics.view('/app/staff/team')
  },[teamPage,id,session.role])
  const expired = useCallback(() => {
    clearStaffDrafts()
    queryClient.removeQueries({queryKey:[queryKey]})
    void queryClient.invalidateQueries({queryKey:sessionKey})
    void nav('/app/',{replace:true})
  },[nav])
  async function logout() {
    setSigningOut(true); setError(null)
    try { await mvpRequest('/logout',{},session.email); queryClient.setQueryData(sessionKey,null); expired() }
    catch (e) { setError(e) }
    finally { setSigningOut(false) }
  }
  const { email, role } = session
  return <StaffLeaveMessage.Provider value={leaveMessage}>
    <AccountCabinet confirmLeave={()=>!leaveMessage.current || window.confirm(leaveMessage.current)}
      logout={<button data-cabinet-logout type="button" className="bl-btn bl-btn--s" disabled={signingOut} onClick={() => void logout()}><LogOut size={16} aria-hidden="true"/>выйти</button>}>
        {error !== null && error !== undefined && <Retry error={error} retry={() => void logout()}/>}
        {contractId ? <StaffContract email={email} id={contractId} onExpired={expired}/> : offersPage && !offerKey ? <Navigate replace to={{pathname:home,search:location.search}} state={routeState}/>
          : offerKey || (!id && params.get('catalog')==='1') ? <StaffOffers offerKey={offerKey} email={email} request={staffRequest} onExpired={expired}/> : teamPage ? role === 'admin'
          ? <StaffTeam adminEmail={email} onExpired={expired}/>
          : <p className="bl-notice" role="status">Управлять доступом могут администраторы. <Link to={home}>К кампаниям</Link></p>
          : id ? <SubmissionDetails key={id} email={email} id={id} onExpired={expired}/>
          : params.get('view')==='tasks' ? <StaffTasks email={email} onExpired={expired}/>
          : <CampaignBoard email={email} onExpired={expired}/>}
    </AccountCabinet>
  </StaffLeaveMessage.Provider>
}
