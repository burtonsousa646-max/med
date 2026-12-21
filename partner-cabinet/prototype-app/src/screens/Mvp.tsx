import { partnerPreviewPath } from '../../shared/market'
import { cloneElement, useEffect, useId, useMemo, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Check, CircleAlert, Ellipsis, Eye } from 'lucide-react'
import { ContractStep, ContractDocument, contractKey } from './CampaignContract'
import type { ContractRecord } from '../../shared/campaign-contract'
import { useSearchParams } from 'react-router'
import { toast } from '../ui'
import { Select } from '../Select'
import { MarketCardPreview } from './BenefitCard'
import { promoMarketCard, promoOffer } from '../../shared/campaign-market'
import { maxCreativeDescription } from '../../shared/offer-image'
import type { OfferAiInput, OfferAiResponse } from '../../shared/offer-ai'
import { emptyOffer } from '../../shared/campaign-offer'
import { MvpAudience, OfferLocations } from './MvpAudience'
import { PromoPreview, PromoSummary } from './PromoSummary'
import { areaOf, geo, offerForCustomer, audienceText, invalidAudienceFields, submittedTargeting, promoDay, promoErrors, validPromoImage, type MvpSession, type Profile, type Promo, type Receipt } from '../../shared/mvp-promo'
import { CompanyInnForm, savePartnerCompany, LogoutButton, useMvpSession, mvpRequest, errorMessage, draftKey } from './MvpSession'
import { demoSiteProfile, partnerDemo } from './mvp-demo'
import { campaignProgress } from '../../shared/cabinet-dashboard'
import { CabinetDashboard } from './CabinetDashboard'
import { AccountCabinet, CampaignStatus } from './AccountCabinet'
import { readSiteInfo, queryClient } from '../api'
import { normalizeBusinessWebsite, offerSourceHint } from '../../shared/campaign-business'
import { companyFromPage, searchPage, pageSearchQuery, type SiteCompany } from '../../shared/site-company'
import { siteOfferFields, siteOfferText } from '../../shared/offer-import'
import { contractMailbox, markManual, maxOfferSourceLength, mergeSource, offerFromTerms, type ContractInput, type PartnerDraft, type SavedPartnerDraft } from '../../shared/partner-campaign-draft'
import { readDraft, draftUrl, localDraft, recoverDraft, useDraftSave } from './PartnerDraft'
import { clearBackup } from './partner-draft-backup'
import { analytics } from '../analytics'
import { MvpPhoto, preparePhoto } from './MvpPhoto'
import { prepareAsset } from './CampaignSiteAssets'
import './offer-editor.css'
import './mvp-campaign.css'
import { rub } from '../data'

export function PartnerCabinet({children,confirmLeave}:{children:ReactNode;confirmLeave?:()=>boolean}) {
  return <AccountCabinet confirmLeave={confirmLeave} logout={<LogoutButton/>}>{children}</AccountCabinet>
}

function useCompanies(session:MvpSession) {
  return useQuery({
    queryKey:['partner-companies',session.email],
    queryFn:()=>mvpRequest<Profile[]>('/companies',undefined,session.email),
    enabled:!!session.profile, retry:false, gcTime:0,
  })
}

export function PartnerCompany() {
  const session=useMvpSession(), {profile}=session
  const companies=useCompanies(session)
  const [params]=useSearchParams(), nav=useNavigate()
  const back=params.get('return')??''
  useEffect(()=>{if(profile && /^\/app\/materials(?:\?|$)/.test(back))void nav(back,{replace:true})},[profile,back,nav])
  const [editing,setEditing]=useState(false)
  const [changing,setChanging]=useState(false)
  const [feedback,setFeedback]=useState('')
  const [error,setError]=useState('')
  const changeButton=useRef<HTMLButtonElement>(null)
  function closeEditor() {
    setEditing(false)
    requestAnimationFrame(()=>changeButton.current?.focus())
  }
  useEffect(() => { analytics.view('/app/company') }, [])
  async function selectCompany(item:Profile) {
    setChanging(true);setError('');setFeedback('')
    try {
      await savePartnerCompany(session,item,{})
      setFeedback('Для новых предложений выбрана организация «'+item.company+'».')
    } catch(e) {setError(errorMessage(e))}
    finally {setChanging(false)}
  }
  const items=profile?[profile,...(companies.data??[]).filter(item=>item.inn!==profile.inn)]:[]
  return <PartnerCabinet>
    <section className="bl-section mvp-sheet bl-stack mvp-organizations">
      <div className="mvp-offer-head">
        <h1 className="bl-h2">Мои организации</h1>
        {profile&&!editing&&<button type="button" ref={changeButton} className="bl-btn bl-btn--s" disabled={changing}
          onClick={()=>{setFeedback('');setError('');setEditing(true)}}>Добавить организацию</button>}
      </div>
      {(!profile||editing)&&<div className="bl-stack">
        {editing&&<h2 className="bl-h4">Новая организация</h2>}
        <p>{back.startsWith('/app/materials')?'Укажите компанию, чтобы добавить её реквизиты на постер. Затем вы вернётесь к материалам.':
          'Укажите ИНН компании или ИП. Мы сохраним организацию для следующих предложений.'}</p>
        <CompanyInnForm session={session} onClose={editing?closeEditor:undefined}
          onConfirm={()=> { setFeedback('Организация сохранена и выбрана для новых предложений.'); }}/>
      </div>}
      {items.map(item=><article key={item.inn} className="mvp-organization">
        <div>
          <h2 className="bl-h4">{item.company}</h2>
          <p>ИНН <span>{item.inn}</span>{item.addr&&' · '+item.addr}</p>
        </div>
        {item.inn===profile?.inn?<span className="mvp-active-company"><Check size={18} aria-hidden="true"/>Выбрана</span>
          :<button className="bl-btn bl-btn--s" disabled={changing||editing} aria-label={'Выбрать '+item.company}
            onClick={()=>void selectCompany(item)}>Выбрать</button>}
      </article>)}
      {companies.isError&&<p role="alert">Не удалось загрузить список организаций. <button className="mvp-requisite-link" onClick={()=>void companies.refetch()}>Повторить</button></p>}
      {error&&<p role="alert" className="bl-error">{error}</p>}
      {feedback&&<p role="status">{feedback}</p>}
    </section>
  </PartnerCabinet>
}

export function PartnerCampaigns() {
  useEffect(() => { analytics.view('/app/campaigns') }, [])
  return <PartnerCabinet><CabinetDashboard/></PartnerCabinet>
}

const SUGGEST: Promo = { design: 'plain', code: '', off: '', cond: '', site: '', till: promoDay(30) }

function Field({ label, err, wide, optional, children }: {
  label: string; optional?:boolean; err?: string; wide?: boolean; children: ReactElement<ComponentProps<'input' | 'textarea'>>
}) {
  const id = useId()
  const description = [children.props['aria-describedby'], err && id].filter(Boolean).join(' ')
  return (
    <label className={`bl-field${err ? ' is-error' : ''}${wide ? ' is-wide' : ''}`}>
      <span className="bl-field__label" id={id+'-label'}>{label}{optional&&<span className="mvp-field-optional">Необязательно</span>}</span>
      {cloneElement(children, {'aria-labelledby':id+'-label','aria-describedby':description || undefined})}
      {err && <span id={id} className="bl-field__caption">{err}</span>}
    </label>
  )
}

function OfferSuggestion({session, promo, onApply}:{session:MvpSession; promo:Promo; onApply:(text:string)=>void}) {
  const [busy,setBusy] = useState(false), [suggestion,setSuggestion] = useState(''), [message,setMessage] = useState('')
  async function generate() {
    setBusy(true); setSuggestion(''); setMessage('')
    try {
      const input: OfferAiInput = { mode:'manual', name:promo.brandName ?? '', category:promo.activity ?? '',
        offer:{ ...emptyOffer, title:promo.cond, discount:promo.off, until:promo.till },
        request:'Предложи одну короткую формулировку для карточки на русском, до шестидесяти символов. Сохрани указанные условия и суммы. Верни текст в patch.title. Не придумывай ограничений.',
        hasImage:false, hasLogo:false }
      const result = await mvpRequest<OfferAiResponse>('/offer-ai',input,session.email,AbortSignal.timeout(28_000))
      const answer = result.source === 'disabled' ? undefined : result.answer
      const text = answer?.patch.title?.trim()
      if (text && text.length <= 60) setSuggestion(text)
      else if(answer?.question)setMessage(answer.question)
      else fromTerms()
    } catch { fromTerms() }
    finally { setBusy(false) }
  }
  function fromTerms(){
    const text=offerFromTerms(promo)
    setSuggestion(text)
    setMessage(text?'Вариант из ваших данных.':'Укажите название бренда или условия акции, чтобы собрать текст.')
  }
  return <div className="bl-stack">
    <div><button type="button" className="bl-btn bl-btn--s" disabled={busy} onClick={()=>void generate()}>{busy ? 'Готовим вариант…' : 'Предложить текст оффера'}</button></div>
    <div aria-live="polite">{suggestion && <><p>{suggestion}</p><button type="button" className="bl-btn bl-btn--s" onClick={()=>{onApply(suggestion);setSuggestion('')}}>Использовать текст</button></>}{message && <p className="bl-caption">{message}</p>}</div>
  </div>
}

type SetupStep = {
  title:string
  description:string
  state:'incomplete'|'complete'|'loading'|'error'
}

const stepStates = {
  incomplete:'Шаг не завершён', complete:'Шаг завершён',
  loading:'Загрузка', error:'Статус неизвестен',
}
const stepIcons = {complete:Check,loading:Ellipsis,error:CircleAlert}

function CampaignStepper({items,step,onSelect,disabled}:{
  items:SetupStep[]; step:number; onSelect:(step:number)=>void; disabled:boolean
}) {
  return <nav className="mvp-stepper" aria-label="Настройка кампании">
    <ol>{items.map(({title,description,state},index)=>{
      const number=index+1
      const Icon=state==='incomplete'?null:stepIcons[state]
      return <li key={title} data-state={state}>
        <button type="button" onClick={()=> { onSelect(number); }} disabled={disabled}
          aria-current={step===number?'step':undefined} aria-label={String(number)+'. '+title}
          aria-describedby={'setup-state-'+String(number)+' setup-step-'+String(number)}>
          <span className="mvp-stepper__marker" aria-hidden="true">{Icon?<Icon size={17} strokeWidth={2.3}/>:number}</span>
          <span className="mvp-stepper__title">{title}</span>
          <span hidden id={'setup-state-'+String(number)}>{stepStates[state]}.</span>
          <span className="mvp-stepper__description" id={'setup-step-'+String(number)}>{description}</span>
        </button>
      </li>
    })}</ol>
  </nav>
}

function NewDraft() {
  const [id] = useState(() => crypto.randomUUID())
  return <Navigate replace to={draftUrl(id)}/>
}

type DraftLookup = SavedPartnerDraft | {submissionId:string} | null
const readDraftStatus = (id:string,email:string) =>
  mvpRequest<DraftLookup>('/drafts/'+encodeURIComponent(id)+'?includeSubmission=true',undefined,email,AbortSignal.timeout(10_000))

export function MvpPromo() {
  const session=useMvpSession(), [params]=useSearchParams()
  const [legacy]=useState(()=>readDraft(session))
  const id=params.get('draft')
  const valid=!!id && /^[a-f0-9-]{36}$/i.test(id)
  const result=useQuery({queryKey:['partner-draft',session.email,session.profile?.inn??'',id],enabled:valid,
    queryFn:()=>readDraftStatus(id??'',session.email),retry:false,staleTime:0,gcTime:0,
    refetchOnWindowFocus:false,refetchOnReconnect:false})
  if(!valid)return <NewDraft/>
  const status=(result.error as {status?:number}|null)?.status
  const offline=(result.isError||result.fetchStatus==='paused') && result.data===undefined && ![401,403,404,409].includes(status??0)
    ? localDraft(session,id) : undefined
  const error=result.isError && !offline && result.data===undefined
    ? (status && status<500 ? errorMessage(result.error) : 'Не удалось открыть черновик. Проверьте подключение и повторите.')
    : undefined
  return <DraftLoader key={id} id={id} remote={offline??result.data} legacy={legacy?.key===id?legacy:null} error={error} retry={()=>void result.refetch()}/>
}

function DraftLoader({id,remote,legacy,error,retry}:{id:string;remote:DraftLookup|undefined;legacy:ReturnType<typeof readDraft>;error?:string;retry?:()=>void}) {
  const session=useMvpSession(),nav=useNavigate()
  const submissionId=remote && 'submissionId' in remote ? remote.submissionId : undefined
  useEffect(()=>{
    if(!submissionId)return
    clearBackup(session.email,id)
    if(legacy){try{sessionStorage.removeItem(draftKey(session))}catch{ /* Кампания уже принята. */ }}
    void nav('/app/campaigns/'+submissionId,{replace:true})
  },[submissionId,session,id,legacy,nav])
  // При смене организации оставляем открытый редактор на месте.
  const first=useRef<SavedPartnerDraft|null|undefined>(undefined)
  if(submissionId)return <PartnerCabinet><p role="status">Открываем кампанию…</p></PartnerCabinet>
  if(first.current===undefined && (remote===null || remote && 'data' in remote))first.current=remote
  if(first.current===undefined)return <PartnerCabinet>{error?<><p role="alert">{error}</p><button type="button" className="bl-btn" onClick={retry}>Повторить</button></>:<p role="status">Открываем черновик…</p>}</PartnerCabinet>
  return <PromoEditor id={id} remote={first.current} legacy={legacy}/>
}

function PromoEditor({id,remote,legacy}:{id:string;remote:SavedPartnerDraft|null;legacy:ReturnType<typeof readDraft>}) {
  const session=useMvpSession(),nav=useNavigate()
  const [params]=useSearchParams()
  const [restored]=useState(()=>recoverDraft(session,id,remote))
  const [draft]=useState<PartnerDraft>(()=>restored??(legacy
    ? {promo:legacy.promo,step:[3,1,2][legacy.step-1]??1,adReviewed:legacy.adReviewed,audienceReviewed:false,sourceReady:true}
    : {promo:{...SUGGEST,till:promoDay(30),addresses:['']},step:params.get('step')==='contract'?3:1,adReviewed:false,audienceReviewed:false,sourceReady:true}))
  // В старых черновиках 2 — отдельная аудитория, 3 — оформление.
  const [outdatedAudience,setOutdatedAudience]=useState(()=>invalidAudienceFields(draft.promo))
  const [step,setStep]=useState(draft.step===2?1:draft.step),[adReviewed,setAdReviewed]=useState(draft.adReviewed),[audienceReviewed,setAudienceReviewed]=useState(draft.audienceReviewed)
  const [orderSite,setOrderSite]=useState(draft.orderSite)
  const [siteBusy,setSiteBusy]=useState(false),[siteMessage,setSiteMessage]=useState('')
  const sourceField = useRef<HTMLInputElement>(null)
  const [siteChecked,setSiteChecked]=useState(false)
  // Начальный срок можно заменить датой с сайта. Срок, введённый партнёром, сохраняем.
  const [imported,setImported]=useState(draft.imported ?? (!legacy && (!restored || !draft.sourceReady)
    ? {website:'',values:{till:draft.promo.till}} : undefined))
  const [sourceText,setSourceText]=useState(draft.sourceText)
  const [creativeSource,setCreativeSource]=useState(draft.creativeSource)
  const [searchLink,setSearchLink]=useState('')
  const [preview,setPreview]=useState(false),[validationRequested,setValidationRequested]=useState(false)
  const siteRequest=useRef<AbortController|null>(null)
  useEffect(()=>()=>siteRequest.current?.abort(),[])
  const contract=useQuery({queryKey:contractKey(session.email,id),queryFn:()=>mvpRequest<ContractRecord|null>('/contracts/'+id,undefined,session.email),refetchInterval:10_000,retry:false})
  const record=contract.data??null
  const saveContract=(r:ContractRecord)=>{queryClient.setQueryData(contractKey(session.email,id),r);void queryClient.invalidateQueries({queryKey:['mvp-campaigns',session.email]})}
  const companies=useCompanies(session)
  const [switching,setSwitching]=useState(false)
  const [switchError,setSwitchError]=useState('')
  const [contractInput,setContractInput]=useState<ContractInput>(()=>draft.contractInput??{})
  const canReuse=!!session.profile && contract.data!==undefined && !record && step===1 && !Object.keys(contractInput).length
  const reusable=useQuery({
    queryKey:['reusable-contract',session.email,session.profile?.inn],
    queryFn:()=>mvpRequest<ContractRecord|null>('/contracts/reusable',undefined,session.email),
    enabled:canReuse, retry:false, gcTime:0,
  })
  const existing=canReuse && reusable.data?.inn===session.profile?.inn ? reusable.data : null
  const [invalidMedia] = useState(()=>({
    photo:!validPromoImage(draft.promo.photo,'photo'),
    logo:!validPromoImage(draft.promo.logo,'logo'),
  }))
  const [p, setP] = useState<Promo>(()=>({
    ...draft.promo,
    ...Object.fromEntries(outdatedAudience.map(key=>[key,undefined])),
    photo:invalidMedia.photo ? undefined : draft.promo.photo,
    logo:invalidMedia.logo ? undefined : draft.promo.logo,
  }))
  const [uploading, setUploading] = useState(false)
  const [sendFeedback,setSendFeedback]=useState<{message:string;error?:boolean}>()
  const [submissionState,setSubmissionState]=useState<'ready'|'sending'|'unknown'|'checking'>('ready')
  const checking = submissionState==='checking'
  const sending = submissionState==='sending' || checking
  const needsCheck = submissionState==='unknown' || checking
  const pending = useRef(false)
  // Подтверждение потерянного ответа учитываем только в редакторе, который отправил запрос.
  const confirmAttempt=useRef<(() => void) | null>(null)
  const sendMessage = useRef<HTMLParagraphElement>(null)
  useEffect(()=>{
    if(sendFeedback && !checking)sendMessage.current?.focus()
  },[sendFeedback,checking])
  const data = useMemo(() => ({
    promo: p, step, adReviewed, audienceReviewed, sourceReady:true, contractInput, imported, creativeSource,
    sourceText, orderSite,
  }), [p, step, adReviewed, audienceReviewed, contractInput, imported, creativeSource, sourceText, orderSite])
  const save=useDraftSave(session.email,id,data,remote,!restored && !legacy && draft.step===1)
  const previousStep = useRef<number | null>(null)
  useEffect(() => {
    analytics.view('/app/campaigns/new', { resumed: !!(restored || legacy) })
    if (step === 3 && previousStep.current !== 3) analytics.event('mvp_requisites_view')
    previousStep.current = step
  }, [step, restored, legacy])
  useEffect(()=>{
    if(save.status==='Сохранено' && legacy){try{sessionStorage.removeItem(draftKey(session))}catch{ /* Очистка копии не влияет на сохранённый черновик. */ }}
  },[save.status,legacy,session])
  function applySource(fields:Partial<Promo>,website:string,message:string,description='',source?:string) {
    const next=mergeSource(p,fields,website,imported)
    const logo=imported?.manual?.includes('logo') || p.logo && !p.logo.website ? p.logo : fields.logo || (p.logo?.website===website ? p.logo : undefined)
    setP(current=>({...current,...next.patch,site:website,logo}))
    setImported(next.imported)
    if(source || imported?.website && imported.website!==website)setSourceText(source)
    setCreativeSource(description.trim().replace(/\s+/g,' ').slice(0,maxCreativeDescription) || undefined)
    setSiteMessage(message + (!(next.patch.till ?? p.till) ? ' Укажите срок действия акции.' : ''))
    setSearchLink('')
  }
  async function readWebsite() {
    if(siteBusy || uploading || sending)return
    const report=setSiteMessage
    const website=normalizeBusinessWebsite(p.site)
    if (!website) {
      sourceField.current?.focus()
      setSiteChecked(true)
      return
    }
    const page=new URL(website)
    const hint=offerSourceHint(page)
    if(hint){report(hint);return}
    const ctrl=new AbortController();siteRequest.current=ctrl;setSiteBusy(true);report('');setSearchLink('')
    const cancelled=()=>ctrl.signal.aborted
    try {
      let reason='На странице нет описания предложения. Укажите другую ссылку или заполните поля вручную.'
      try {
        const info=partnerDemo ? {profile:demoSiteProfile(website),assets:[]} : await readSiteInfo(website,ctrl.signal,{brandOnly:true})
        const site=info.profile
        if(cancelled())return
        const fields=siteOfferFields(site)
        const description=['offerText' in site ? site.offerText : '',site.description,site.subject].filter(Boolean).join(' ')
        const company=companyFromPage(page,site.subject,site.description,site.name===site.subject?'':site.name)
        let logo:Promo['logo']
        if(!imported?.manual?.includes('logo') && (!p.logo || p.logo.website)){
          for(const asset of info.assets.filter(a=>a.kind==='logo' && !/^(?:www\.)?ozon\.ru$/.test(page.hostname))){
            try{
              const icon=asset.source==='icon'
              const file=await prepareAsset(asset,0)
              logo={...await preparePhoto(file,'logo',icon),name:icon?'Иконка сайта':'Логотип с сайта',website}
              break
            }catch{ /* Try the next candidate, such as a favicon. */ }
          }
        }
        if(cancelled())return
        const source=siteOfferText(site)
        const hasOffer=!!(fields.code || fields.off || fields.terms || fields.till)
        if(hasOffer || company.brandName || company.activity || logo){
          if(/промо[- ]?код|скидк[аиу]/i.test(company.activity || ''))delete company.activity
          if(/промо[- ]?код|\d\s*%/i.test(company.brandName || ''))delete company.brandName
          applySource({...fields,...company,logo},website,hasOffer?'Проверьте условия акции с сайта.':'Данные компании загружены. Заполните условия акции.',description,
            hasOffer ? source : undefined)
          return
        }
      } catch(error) {
        if(cancelled())return
        if(error instanceof Error)reason=error.message
      }
      const indexed=searchPage(website)
      if(indexed){
        setSearchLink('https://yandex.ru/search/?'+new URLSearchParams({text:pageSearchQuery(indexed)}).toString())
        if(!partnerDemo){
          report('Ищем описание компании в Яндексе…')
          const result=await mvpRequest<{company:SiteCompany|null}>('/site-search',{website:indexed.href},session.email,AbortSignal.any([ctrl.signal,AbortSignal.timeout(6500)])).catch(()=>null)
          if(cancelled())return
          if(result?.company){
            applySource(result.company,website,'Данные о компании взяты из поиска Яндекса.')
            return
          }
        }
      }
      report(reason)
    } finally {if(!ctrl.signal.aborted)setSiteBusy(false)}
  }
  const set = (k: keyof Promo) => (e: { target: { value: string } }) => {
    if(k==='cond' || k==='terms' || k==='site')setCreativeSource(undefined)
    const value = e.target.value
    setImported(current=>markManual(current,k))
    setP(current=>({...current,[k]:k==='code' ? value.toUpperCase() : value}))
  }
  const subject=p.activity?.trim() || p.brandName?.trim()
  const description=[...new Set([subject, p.cond.trim(), p.terms?.trim(), creativeSource].filter(Boolean))].join('\n').slice(0,maxCreativeDescription)
  const creativeCategory=p.activity?.trim() || session.profile?.category?.trim() || ''
  const creativeTitle=p.cond.trim() || p.activity?.trim() || p.terms?.trim() || creativeSource || subject || ''
  const creativeBrief=description.trim().length>=3 ? {
    description, category:creativeCategory.length>=3 ? creativeCategory.slice(0,100) : 'Товары и услуги',
    title:(creativeTitle.length>=5 ? creativeTitle : 'Предложение: '+creativeTitle).slice(0,90),
  } : null
  const manual=contractInput.method==='manual' ? contractInput.manual : undefined
  const inn=record?.inn ?? manual?.inn ?? contractInput.confirmedInn ?? contractInput.inn ?? session.profile?.inn
  const company=companies.data?.find(item=>item.inn===inn)
  const advertiser=(manual?.fields.legalName ?? contractInput.fields?.legalName ?? record?.company ?? existing?.company
    ?? contractInput.companyName ?? company?.company ?? (inn===session.profile?.inn ? session.profile?.company : ''))?.trim() || ''
  const suggestedBrand=imported?.manual?.includes('brandName') ? undefined : company?.suggestedBrand
  const offer=offerForCustomer(p,orderSite,suggestedBrand)
  const err = promoErrors(p,orderSite)
  const invalidFields=(Object.keys(err) as (keyof typeof err)[]).filter(key=>err[key])
  const adValid=invalidFields.every(key=>key==='city' || key==='wishes')
  const audienceValid=!err.city && !err.wishes
  const contractState:SetupStep['state']=record&&!contractInput.editing?'complete':contract.isPending?'loading':contract.isError?'error':'incomplete'
  const steps:SetupStep[]=[
    {title:'Предложение',state:adReviewed&&adValid&&audienceReviewed&&audienceValid?'complete':'incomplete',description:'Условия акции и аудитория'},
    {title:'Оформление',state:contractState,description:'Реквизиты и отправка кампании'},
  ]
  function togglePreview() {
    if (!preview) analytics.event('mvp_preview_open')
    flushSync(()=> { setPreview(!preview); })
    document.getElementById(preview?'promo-preview-open':'promo-preview-back')?.focus()
  }
  async function selectOrganization(inn:string) {
    const item=companies.data?.find(company=>company.inn===inn)
    if(!item||item.inn===session.profile?.inn||switching)return
    setSwitchError('');if(!needsCheck)setSendFeedback(undefined);setSwitching(true)
    // Привязываем к организации только текущий черновик с проверкой его версии.
    flushSync(()=> { setContractInput({inn}); })
    try {
      await savePartnerCompany(session,item,{draftId:id,draftVersion:await save.flush()})
    } catch(e) {setSwitchError(errorMessage(e))}
    finally {setContractInput({});setSwitching(false)}
  }
  function openRequisites() {
    if(invalidFields.length){showMissing();return}
    if(existing)setContractInput({method:'inn'})
    else if(session.profile && !record && !Object.keys(contractInput).length){
      const {inn}=session.profile
      setContractInput({method:'inn',inn,confirmedInn:inn})
    }
    selectStep(3)
  }
  function selectStep(next:number,focusId?:string,validate=false) {
    if(next===step && !focusId){setPreview(false);return}
    flushSync(()=>{
      if(validate)setValidationRequested(true)
      if(step===1 && next!==step)setAdReviewed(adValid)
      if(step===1 && next!==step)setAudienceReviewed(audienceValid)
      if(next===1 && !record && contractInput.method==='inn' && Object.keys(contractInput).length===1)setContractInput({})
      setStep(next);setPreview(false)
    })
    const heading=next===1?'promo-site':'promo-contract'
    const target=focusId?document.getElementById(focusId):null
    const focusTarget=target??document.getElementById(heading)
    focusTarget?.focus()
  }
  function showMissing() {
    analytics.event('mvp_validation_error', { stage: 'offer', error_count: invalidFields.length })
    selectStep(1,'promo-'+invalidFields[0],true)
  }
  function openSubmitted(campaignId:string,message:string) {
    save.finish()
    if(legacy){try{sessionStorage.removeItem(draftKey(session))}catch{ /* Кампания уже принята. */ }}
    void queryClient.invalidateQueries({queryKey:['mvp-campaigns',session.email]})
    toast(message)
    void nav('/app/campaigns/'+campaignId,{replace:true})
  }
  async function findSubmission() {
    const result=await readDraftStatus(id,session.email)
    if(result && 'submissionId' in result && typeof result.submissionId==='string' && result.submissionId) {
      confirmAttempt.current?.()
      confirmAttempt.current=null
      openSubmitted(result.submissionId,'Кампания уже принята')
      return true
    }
    if(result===null || 'data' in result && Number.isSafeInteger(result.version))return false
    throw new Error('Не удалось проверить статус кампании.')
  }
  function unknownSubmission() {
    setSubmissionState('unknown')
    setSendFeedback({message:'Не удалось подтвердить отправку. Проверьте, поступила ли кампания.',error:true})
  }
  async function checkSubmission() {
    if(pending.current)return
    pending.current=true
    setSubmissionState('checking')
    try {
      if(await findSubmission())return
      confirmAttempt.current=null
      void contract.refetch()
      setSubmissionState('ready')
      setSendFeedback({message:save.conflict
        ? 'Кампания ещё не поступила. Откройте сохранённую версию и повторите отправку.'
        : 'Кампания ещё не поступила. Отправьте её из черновика.'})
    } catch {
      setSubmissionState('unknown')
      setSendFeedback({message:'Статус пока неизвестен. Проверьте подключение и повторите проверку.',error:true})
    } finally { pending.current=false }
  }
  async function submissionFailed(error:unknown,source:'campaign'|'contract') {
    analytics.event('mvp_submit_error')
    const status=(error as {status?:number}|null)?.status
    if(status && status<500)confirmAttempt.current=null
    if(status===409) {
      try { if(await findSubmission())return }
      catch { unknownSubmission();return }
      void contract.refetch()
    }
    if(status && status<500) {
      setSubmissionState('ready')
      const message=status===413 && source==='campaign'
        ? 'Материалы кампании слишком большие. Загрузите фото меньшего размера.' : errorMessage(error)
      setSendFeedback({message,error:true})
    } else unknownSubmission()
  }
  async function launch(prepared:ContractRecord,reuse=false) {
    if(pending.current || needsCheck)return
    if(invalidFields.length){showMissing();return}
    pending.current=true
    setSubmissionState('sending')
    setSendFeedback(undefined)
    analytics.event('mvp_submit_attempt', { reused: reuse })
    try {
      const draftVersion=await save.flush()
      const promo = { ...offer, ...submittedTargeting(p) }
      const parameters={
        stage: prepared.signedAt ? 'moderation' : 'contract', reused: reuse,
        online: !!p.online, has_image: !!promo.photo, address_count: promo.addresses?.length ?? 0,
      } as const
      confirmAttempt.current=()=>{ analytics.event('mvp_campaign_submitted',parameters) }
      const result = await mvpRequest<{id: string; created: boolean} | null>('/campaigns', {
        key:id, inn:prepared.inn, promo, draftVersion, awaitSignature:!prepared.signedAt,
        ...(reuse && {reusableContract:{id:prepared.id,version:prepared.version}}),
      },session.email,AbortSignal.timeout(30_000))
      if (!result?.id || typeof result.created !== 'boolean') throw new Error('Не удалось подтвердить отправку кампании')
      if(result.created)confirmAttempt.current()
      confirmAttempt.current=null
      openSubmitted(result.id,!result.created ? 'Кампания уже принята' : prepared.signedAt
        ? 'Кампания принята. Началась модерация.'
        : partnerDemo ? 'Кампания принята. Подпишите договор и отправьте его по почте.'
        : 'Кампания принята. Подпишите договор и загрузите его в карточке кампании.')
    } catch (e) { await submissionFailed(e,'campaign') }
    finally { pending.current=false }
  }
  const previewButton=<button type="button" className="bl-btn bl-btn--s mvp-preview-toggle" id="promo-preview-open" aria-label="Предпросмотр предложения" onClick={togglePreview}>
    <Eye size={18} aria-hidden="true"/><span>Предпросмотр</span>
  </button>
  const nextHint=record?.signedAt?'Проверьте реквизиты. После отправки начнётся модерация.':'Дальше укажите реквизиты компании. Договор нужно подписать после отправки.'
  if(record?.submissionId && !needsCheck && !sending)return <Navigate to={'/app/campaigns/'+record.submissionId} replace/>
  return (
    <PartnerCabinet confirmLeave={save.confirmLeave}>
      <div className="mvp-editor-head">
        {existing ? <span className="bl-h4">По действующему договору</span> :
          <CampaignStepper items={steps} step={step===3?2:1} onSelect={n=> { if(n===2)openRequisites(); else selectStep(1) }} disabled={sending||uploading||siteBusy||switching}/>}
        <div className="mvp-savebar">
          {save.status ? <>
            <span role="status">Черновик · <span>{save.status}</span></span>
            {save.conflict?
              <button className="bl-btn bl-btn--s" onClick={()=>{save.reload()}}>Открыть сохранённую версию</button>:
              !['Сохраняем…','Сохранено'].includes(save.status)&&<button className="bl-btn bl-btn--s" onClick={()=>void save.flush().catch(()=>{})}>Повторить сохранение</button>}
            <button className="bl-btn bl-btn--s" disabled={save.conflict||sending||uploading||siteBusy||switching} onClick={()=>void save.flush().then(()=>nav('/app/campaigns',{replace:true})).catch(()=>{ /* Ошибку показывает статус сохранения. */ })}>Сохранить и выйти</button>
          </> : <Link className="bl-btn bl-btn--ghost" to="/app/campaigns" replace><ArrowLeft size={16} aria-hidden="true"/>К кампаниям</Link>}
        </div>
      </div>
      {sendFeedback&&<div className="bl-section mvp-sheet bl-stack">
        <p ref={sendMessage} tabIndex={-1} role={sendFeedback.error?'alert':'status'} className={sendFeedback.error?'bl-error':undefined}>{sendFeedback.message}</p>
        {needsCheck&&<div><button type="button" className="bl-btn bl-btn--primary" disabled={checking||uploading||switching}
          onClick={()=>void checkSubmission()}>{checking?'Проверяем статус…':'Проверить статус'}</button></div>}
      </div>}
      {step===1 && <form noValidate className={'mvp-promo mvp-offer-editor '+(preview?'is-preview':'')} onSubmit={e=>{
        e.preventDefault()
        if(uploading||siteBusy||sending||switching||reusable.isLoading)return
        if(!existing)openRequisites()
      }}>
        <h1 className="mvp-sr-only">Предложение для клиентов</h1>
        {preview && <button type="button" className="bl-btn mvp-preview-toggle" id="promo-preview-back" onClick={togglePreview}>К предложению</button>}
        <div className="mvp-card-stack" inert={sending||switching}>
          <section className="bl-section mvp-sheet mvp-site-import" aria-label="Автозаполнение">
            <div className="mvp-site-row">
              <Field label="Сайт или страница акции" optional err={validationRequested||siteChecked?err.site:undefined}>
                <input ref={sourceField} id="promo-site" type="url" className="bl-input" placeholder="example.ru" autoCapitalize="none" autoCorrect="off"
                  value={p.site} maxLength={250} disabled={siteBusy||uploading||sending} aria-invalid={(validationRequested||siteChecked)&&!!err.site}
                  onChange={event=>{set('site')(event);setSiteChecked(false);setSiteMessage('');setSearchLink('')}}
                  onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();void readWebsite()}}}/>
              </Field>
              <button type="button" className="bl-btn bl-btn--primary" disabled={siteBusy||uploading||sending||!p.site.trim()} onClick={()=>void readWebsite()}>
                {siteBusy?'Ищем данные…':'Заполнить с сайта'}
              </button>
            </div>
            {siteMessage && <p className="bl-caption" role="status">{siteMessage}</p>}
            {searchLink && !siteBusy && <a href={searchLink} target="_blank" rel="noreferrer">Посмотреть страницу в поиске Яндекса</a>}
          </section>
          <section className="bl-section mvp-sheet" aria-labelledby="promo-offer-heading">
            <div className="mvp-offer-head">
              <h2 className="bl-h4" id="promo-offer-heading">Предложение</h2>
              {existing&&previewButton}
            </div>
            <fieldset className="mvp-group" aria-labelledby="promo-offer-heading" disabled={uploading||siteBusy||sending}>
              <div className="mvp-terms">
                <div className="is-wide mvp-identity">
                  <MvpPhoto kind="logo" photo={p.logo} initialError={invalidMedia.logo && !p.logo ? "Логотип из черновика не открылся. Загрузите его заново." : undefined} busy={uploading||siteBusy||sending} onBusy={setUploading} onChange={logo=>{setImported(current=>markManual(current,'logo'));setP(current=>({...current,logo}))}}/>
                  <Field label="Название бренда"><input className="bl-input" aria-describedby={!offer.brandName?.trim()?'promo-brand-hint':undefined} value={offer.brandName??''} placeholder="Как на вывеске или сайте" maxLength={80} onChange={set('brandName')}/></Field>
                </div>
                {!offer.brandName?.trim() && <p id="promo-brand-hint" className="is-wide mvp-online-help">{advertiser?'Без бренда покажем название компании «'+advertiser+'».':'Без бренда покажем название компании из реквизитов.'}</p>}
                <Field label="Заголовок предложения" err={validationRequested?err.cond:undefined} wide><input className="bl-input" aria-invalid={validationRequested&&!!err.cond} id="promo-cond" value={p.cond} onChange={set('cond')} placeholder="Например, на первый заказ от 800 ₽" maxLength={60} /></Field>
                <Field label="промокод" err={validationRequested?err.code:undefined}><input className="bl-input" aria-invalid={validationRequested&&!!err.code} id="promo-code" placeholder="Например, START15" value={p.code} onChange={set('code')} maxLength={128} autoCapitalize="characters" spellCheck={false} /></Field>
                <Field label="Скидка, % · от 1 до 90" err={validationRequested?err.off:undefined}><input className="bl-input" aria-invalid={validationRequested&&!!err.off} inputMode="numeric" id="promo-off" value={p.off} onChange={set('off')} maxLength={32} /></Field>
                <Field label="Действует до" err={validationRequested?err.till:undefined}><input className="bl-input" aria-invalid={validationRequested&&!!err.till} type="date" id="promo-till" value={p.till} min={promoDay(1)} onChange={set('till')} /></Field>
                {!p.cond.trim() && !err.off && <div className="is-wide">
                  <OfferSuggestion key={JSON.stringify([offer.brandName,p.activity,p.off,p.till])} session={session} promo={offer}
                    onApply={cond=>{
                      setImported(current=>markManual(current,'cond'))
                      setP(current=>current.cond.trim()?current:{...current,cond})
                      document.getElementById('promo-cond')?.focus()
                    }}/>
                </div>}
                <Field label="Условия акции" wide><textarea id="promo-terms" className="bl-input" rows={3} value={p.terms??''} maxLength={maxOfferSourceLength} onChange={set('terms')} placeholder="Например, по будням с 12 до 16 часов. Скидки не суммируются."/></Field>
                {sourceText && <details className="is-wide mvp-offer-details"><summary>Исходный текст</summary><p className="mvp-terms-copy">{sourceText}</p></details>}
                {(['fee','check'] as const).map(key=>p[key]!==undefined&&(validationRequested||err[key])&&<Field key={key} label={key==='fee'?'Комиссия':'Средний чек'} err={validationRequested?err[key]:undefined}>
                  <input id={'promo-'+key} className="bl-input" inputMode="numeric" value={p[key]} aria-invalid={validationRequested && !!err[key]} onChange={set(key)}/>
                </Field>)}
              </div>
            </fieldset>
            <div className="mvp-photo">
              <fieldset className="mvp-group" id="promo-photo" aria-labelledby="promo-photo-label">
                <legend><span id="promo-photo-label">Фото для карточки</span> <span className="bl-caption">Необязательно</span></legend>
                <MvpPhoto photo={p.photo} creative={{account:session.email,brief:creativeBrief}} busy={uploading||siteBusy||sending} onBusy={setUploading}
                  initialError={invalidMedia.photo && !p.photo && p.usePhoto!==false ? 'Фото из черновика не открылось. Загрузите его заново.' : undefined}
                  onChange={photo=> { setP(current=>({...current, photo, usePhoto:!!photo, design:'plain'})); }}/>
              </fieldset>
            </div>
          </section>
          <OfferLocations value={p} showErrors={validationRequested} onChange={patch=> { setP(current=>({...current,...patch})); }}>
            <Field label="Ссылка для заказа" err={validationRequested?err.orderSite:undefined}>
              <input id="promo-orderSite" className="bl-input" type="url" maxLength={250} placeholder="shop.ru/cart"
                disabled={siteBusy||uploading||sending} autoCapitalize="none" autoCorrect="off" value={offer.site}
                aria-describedby="promo-order-help" aria-invalid={validationRequested&&!!err.orderSite} onChange={event=>{setOrderSite(event.target.value)}}/>
            </Field>
            <p className="mvp-online-help" id="promo-order-help">
              {offer.site.trim()?'На эту страницу клиент перейдёт с витрины. Ссылку можно изменить без повторного заполнения.':'Без ссылки поясните, где клиент сможет ввести промокод.'}
            </p>
            {!offer.site.trim() && <Field label="Где применить промокод" err={validationRequested?err.redeemAt:undefined}>
              <textarea id="promo-redeemAt" className="bl-input" rows={2} maxLength={maxOfferSourceLength}
                value={p.redeemAt??''} onChange={set('redeemAt')} aria-required="true" aria-invalid={validationRequested&&!!err.redeemAt}
                placeholder="Например, в корзине приложения перед оплатой"/>
            </Field>}
          </OfferLocations>
          <MvpAudience value={p} showErrors={validationRequested} outdated={!!outdatedAudience.length}
            onChange={patch=>{
              if(patch.mode)analytics.event('mvp_audience_mode',{method:patch.mode==='auto'?'automatic':'manual'})
              if(outdatedAudience.length)setOutdatedAudience([])
              setP(current=>({...current,...patch}))
            }}/>
          {(canReuse||switching) && companies.data && companies.data.length>1&&<section className="bl-section mvp-sheet">
            <label className="bl-field mvp-company-field"><span className="bl-field__label">Организация для предложения</span>
              <Select aria-label="Организация для предложения" value={session.profile?.inn ?? ''} disabled={uploading||siteBusy||switching||save.conflict}
                onChange={event=>void selectOrganization(event.target.value)}>
                {companies.data.map(item=><option key={item.inn} value={item.inn}>{item.company} · ИНН {item.inn}</option>)}
              </Select>
            </label>
            {switchError&&<p role="alert" className="bl-error">{switchError}</p>}
          </section>}
        </div>

        <div className="mvp-editor-side">
          {!existing && <div className="mvp-preview-column">
            <aside className="bl-section mvp-sheet mvp-live-preview">
              <h2 className="bl-h4">На витрине «Лучшее рядом»</h2>
              <PromoPreview offer={offer} company={advertiser} category={company?.category} examples showAdvertiser/>
            </aside>
          </div>}
          {!existing && <p className="mvp-mobile-hint">{nextHint}</p>}
          <div className={'bl-section mvp-next-row '+(existing?'mvp-repeat':'mvp-continue')}>
            {existing ? <>
              <div className="mvp-repeat-company">
                <strong>{existing.company}</strong>
                <span>ИНН {existing.inn}</span>
                <button type="button" className="mvp-requisite-link" disabled={uploading||siteBusy||sending||switching} onClick={openRequisites}>Указать другие реквизиты</button>
              </div>
              <PromoSummary offer={offer} company={existing.company} category={company?.category} repeat/>
              <p>После отправки кампания поступит на модерацию.</p>
            </> : <><p>{nextHint}</p>{!preview&&previewButton}</>}
            <button className="bl-btn bl-btn--primary"
              type={existing?'button':'submit'} onClick={existing?()=>void launch(existing,true):undefined}
              disabled={uploading||siteBusy||sending||save.conflict||reusable.isLoading||switching||Boolean(existing&&needsCheck)}>
              {submissionState==='sending'?'Отправляем…':existing?'Отправить кампанию':'Перейти к оформлению'}
            </button>
          </div>
        </div>
      </form>}
      {step===3&&<div className="mvp-card-stack mvp-setup-sheet">
        <section className="bl-section mvp-sheet bl-stack">
          <h1 className="bl-h3" id="promo-contract" tabIndex={-1}>Реквизиты компании</h1>
          {contract.isPending?<p role="status">Открываем реквизиты…</p>:contract.isError&&contract.data===undefined?
            <p role="alert">Не удалось открыть реквизиты. <button className="bl-btn" onClick={()=>void contract.refetch()}>Повторить</button></p>:record?.submissionId?null:
            <ContractStep fileBusy={uploading||sending} onReading={setUploading} beforeGenerate={save.flush}
              input={contractInput} update={patch=> { setContractInput(v=>({...v,...patch})); }}
              id={id} record={record} onSave={saveContract} onSubmitCampaign={launch} onSubmitError={error=>submissionFailed(error,'contract')}>
              {legalName=><>
                <PromoSummary offer={offer} company={legalName} category={company?.category} inn={inn}/>
                <div className="mvp-submit">
                  <div><p>{record?.signedAt?'После отправки начнётся модерация.':partnerDemo?'После отправки скачайте договор, подпишите и отправьте по почте.':'После отправки скачайте договор, подпишите его и загрузите в карточке кампании.'}</p></div>
                  <button className="bl-btn bl-btn--primary" type="submit" form="campaign-requisites" value="send"
                    disabled={sending||uploading||save.conflict||needsCheck}
                    onClick={e=>{
                      if(invalidFields.length){e.preventDefault();showMissing();return}
                      if(record && !e.currentTarget.form){e.preventDefault();void launch(record)}
                    }}>{submissionState==='sending'?'Отправляем…':'Отправить кампанию'}</button>
                </div>
              </>}
            </ContractStep>}
        </section>
      </div>}
    </PartnerCabinet>
  )
}

export function MvpDone() {
  const [copyId]=useState(()=>crypto.randomUUID())
  const [params]=useSearchParams()
  const session = useMvpSession(), {id} = useParams()
  const receipt = useQuery({queryKey:['mvp-receipt', session.email, id], queryFn: () => mvpRequest<Receipt>('/campaigns/' + encodeURIComponent(id ?? ''), undefined, session.email), enabled:!!id, refetchInterval:15_000, retry:false, gcTime:0})
  useEffect(() => { if (receipt.data) analytics.view('/app/campaigns/detail') }, [receipt.data])
  if (!id) return <Navigate to="/app/campaigns" replace/>
  if (receipt.isPending) return <PartnerCabinet><p role="status">Открываем кампанию…</p></PartnerCabinet>
  if (receipt.error) return <PartnerCabinet><p role="alert">{errorMessage(receipt.error)}</p><button className="bl-btn" onClick={() => void receipt.refetch()}>Повторить</button><Link to="/app/campaigns">К моим кампаниям</Link></PartnerCabinet>
  const {promo:p, profile:me} = receipt.data
  const {status,publicId,contract} = receipt.data
  const advertiser=contract?.company || me.company
  const progress=campaignProgress(receipt.data)
  const awaitingSignature=progress==='signature'||progress==='signature_review'
  const invoiceSubject='Запрос счёта по кампании '+p.code
  const invoiceText='Здравствуйте! Пришлите, пожалуйста, счёт для '+advertiser+' на оплату размещения по кампании '+p.code+' (№ '+id+').'
  const invoiceLink='mailto:'+contractMailbox+'?subject='+encodeURIComponent(invoiceSubject)+'&body='+encodeURIComponent(invoiceText)
  async function copyInvoice() {
    try {
      await navigator.clipboard.writeText([contractMailbox,invoiceSubject,invoiceText].join('\n\n'))
      toast('Адрес, тема и текст запроса скопированы')
    } catch { window.prompt('Скопируйте запрос и отправьте его на '+contractMailbox,invoiceText) }
  }
  const note = {
    authorization:'Проверяем данные компании и контакт для связи.',
    signature:partnerDemo?'Заявка получена. Подпишите договор и отправьте его по почте.':'Заявка получена. Загрузите подписанный договор. После подтверждения менеджером начнётся модерация.',
    signature_review:'Договор у менеджера. После подтверждения подписи начнётся модерация. Пока от вас ничего не требуется.',
    preparing:'Предложение прошло проверку. Готовим его к публикации.',
    awaiting_payment:'Предложение прошло проверку. Готовим его к публикации.',
    contract:'Менеджер проверяет документы по кампании.',
    review:'Кампания на модерации. Проверяем условия предложения и маркировку.',
    published:'Предложение опубликовано на витрине «Лучшее рядом».',
    archived:'Кампания в архиве. Вы можете создать новую на её основе.',
    stopped:'Показы остановлены. Предложение снято с витрины.',
  }[progress]
  return (
    <PartnerCabinet>
      <Link className="bl-btn bl-btn--ghost" to="/app/campaigns"><ArrowLeft size={16}/>К моим кампаниям</Link>
      <div className="two mvp-done ym-hide-content">
        <section className="bl-section mvp-sheet">
          <CampaignStatus status={status} progress={progress}/>
          <div>
            <h1 className="bl-h1">{promoOffer(p).title}</h1>
            <span className="bl-caption">Промокод {p.code}</span>
          </div>
          <p className="bl-lead">{note}</p>
          {receipt.data.approved&&receipt.data.paid&&<p>Оплата размещения подтверждена.</p>}
          {receipt.data.approved&&!receipt.data.paid&&<div className="mvp-invoice">
            <h2 className="bl-h4">Оплата размещения</h2>
            <strong>{advertiser} · ИНН {contract?.inn || me.inn}</strong>
            <div className="bl-row">
              <a className="bl-btn bl-btn--primary" href={invoiceLink} onClick={()=> { analytics.event('mvp_invoice_click'); }}>Запросить счёт</a>
              <button className="bl-btn" type="button" onClick={()=>void copyInvoice()}>Скопировать запрос</button>
            </div>
            <p className="bl-caption">В почтовом приложении откроется письмо для {contractMailbox}. Код кампании уже в теме.</p>
          </div>}
          {contract&&<details className="mvp-receipt-contract" open={awaitingSignature||params.get('section')==='contract'}>
            <summary>Договор кампании</summary>
            <ContractDocument record={contract}/>
          </details>}
          {publicId && <div className="bl-row">
            <Link className="bl-btn bl-btn--primary" to={partnerPreviewPath(publicId)} state={{fromCampaign:true}} onClick={()=> { analytics.event('mvp_public_offer_click',{source:'receipt'}); }}>Открыть на витрине</Link>
            <Link className="bl-btn" to="/app/statistics">Статистика кампаний</Link>
          </div>}
          <div className="bl-row">
            {me.inn === session.profile?.inn && <Link className="bl-btn" to={'/app/materials?campaign='+encodeURIComponent(id)}>Создать постер A4</Link>}
            <Link className="bl-btn" to="/app/campaigns/new" onClick={()=> { analytics.event('mvp_create_click',{source:'receipt'}); }}>Создать ещё кампанию</Link>
            <Link className="bl-btn" to={draftUrl(copyId)} onClick={e => {
              analytics.event('mvp_create_click',{source:'copy'})
              try { sessionStorage.setItem(draftKey(session), JSON.stringify({ key: copyId, step:2, promo: { ...p, locationPoints:[] } })) }
              catch { e.preventDefault(); toast('Не удалось скопировать условия в черновик') }
            }}>Создать на основе этой кампании</Link>
          </div>
        </section>
        <aside className="bl-section mvp-sheet mvp-preview">
          <h2 className="bl-h4">На витрине «Лучшее рядом»</h2>
          <MarketCardPreview offer={{...promoMarketCard(p,advertiser,me.category),...receipt.data.marketCopy}} advertiser={advertiser}/>
          <dl className="kv kv--narrow mvp-kv">
            {p.redeemAt&&<><dt>где применить промокод</dt><dd className="mvp-terms-copy">{p.redeemAt}</dd></>}
            {p.terms&&<><dt>условия акции</dt><dd className="mvp-terms-copy">{p.terms}</dd></>}{p.site&&<><dt>сайт</dt><dd>{p.site}</dd></>}{p.check && <><dt>средний чек</dt><dd>{rub(+p.check)}</dd></>}{p.fee && <><dt>комиссия</dt><dd>{p.fee} %</dd></>}{p.via && <><dt>передача заказов</dt><dd>{p.via}</dd></>}<dt>аудитория</dt><dd>{audienceText(p)}</dd>
            {areaOf(p)===geo.choices[0] && <><dt>радиус показа</dt><dd>Не задан</dd></>}
            {submittedTargeting(p).wishes && <><dt>пожелания к показу</dt><dd>{p.wishes}</dd></>}
            {p.online ? <><dt>точки продаж</dt><dd>только онлайн</dd></> : !!p.addresses?.length && <><dt>точки продаж</dt><dd><ul className="mvp-submitted-points">{p.addresses.map(a => <li key={a}>{a}</li>)}</ul></dd></>}
          </dl>
        </aside>
      </div>
    </PartnerCabinet>
  )
}
