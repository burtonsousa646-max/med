import { createElement, useEffect, useRef, useState, type MouseEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { ArrowLeft, ArrowUpRight, CalendarDays, ChevronDown, FileText, Globe, MapPin, Navigation, Ticket, X } from 'lucide-react'
import { partnerPreviewHash, staffPreviewHash, type MarketOffer } from '../../shared/market'
import { normalizeOfferAddress } from '../../shared/offer-location'
import { marketArtworkUrl } from '../../shared/beeline-benefits'
import { analytics, type EventParams } from '../analytics'
import '../../../design-system/offer-selections/element.js'
import '../../../design-system/offer-selections/style.css'
import { SubscriberBadge } from '../ui'
import { marketValidity, priceText, summaryFor } from './BenefitCard'
import { useMarketReferral } from './OfferExposure'
import { marketRequest, recordMarketAction, selectMarketOffer } from './market-request'
import { OfferBookmarkButton } from './MarketBookmarks'

const dateLabel = (iso:string) => new Date(iso.slice(0,10)+'T12:00:00Z').toLocaleDateString('ru-RU', {
  day:'numeric', month:'long', year:'numeric', timeZone:'UTC',
})
const capitalize = (value:string) => value.charAt(0).toUpperCase() + value.slice(1)
type Source = NonNullable<MarketOffer['source']>
type Term = Source['sections'][number]

function TermText({section}:{section:Term}) {
  return <div className="market-terms__text">
    {section.text && <p>{section.text.replace(/\n(?:[ \t]*\n)+(?=•)/g,'\n')}</p>}
    {section.links.map((link,i)=><a key={i} href={link.url} target="_blank" rel="noopener noreferrer">
      <FileText size={16} aria-hidden="true"/>{capitalize(link.name)}
    </a>)}
  </div>
}

function SourceTerms({sections}:{sections:Term[]}) {
  const order = (title:string) => /^как/i.test(title) ? 0 : /^условия/i.test(title) ? 1 : 2
  return <div className="market-terms">{[...sections].sort((a,b)=>order(a.title)-order(b.title)).map((s,i)=>
    <details key={`${s.title}${i}`}>
      <summary>{s.title.replace(/^Как|^Условия|^Описание/u, word => word.toLowerCase()).replace(/\?$/,'')}<ChevronDown size={18} aria-hidden="true"/></summary>
      <TermText section={s}/>
    </details>)}</div>
}

function OfferContent({offer,selectedAddress,cabinetPreview,surface}:{offer:MarketOffer;selectedAddress?:string;cabinetPreview:boolean;surface:EventParams['surface']}) {
  const [revealed,setRevealed] = useState(false)
  const [copied,setCopied] = useState('')
  const recorded = useRef('')
  const termsSheet = useRef<HTMLDialogElement>(null)
  const queryClient = useQueryClient()
  const {brand,benefit,condition} = summaryFor(offer)
  useEffect(()=>{
    document.title = brand+' — '+benefit+' · Лучшее рядом'
    if (!cabinetPreview && recorded.current !== offer.id) {
      void recordMarketAction(offer.id,'open')
      analytics.event('market_offer_open', { surface, has_promo: !!offer.offer.promo })
      recorded.current = offer.id
    }
  },[offer.id,brand,benefit,cabinetPreview,surface,offer.offer.promo])
  const {source,website,online,addresses} = offer
  const selected = !online && selectedAddress
    ? addresses.find(address => normalizeOfferAddress(address) === normalizeOfferAddress(selectedAddress))
    : undefined
  const intro = offer.description ?? source?.description
  const description = source?.sections.find(s=>/^описание/i.test(s.title))
  const {promo} = offer.offer
  const artwork = marketArtworkUrl(offer)
  const validity = marketValidity(offer)
  const summaryCondition = !source && (condition==='Онлайн' || addresses.includes(condition)) ? '' : condition
  function recordSelection(action: 'reveal' | 'route' | 'beeline' | 'partner') {
    if (cabinetPreview) return
    void recordMarketAction(offer.id, action === 'beeline' || action === 'partner' ? 'site' : action)
    if (action === 'reveal') analytics.event('market_code_reveal')
    else if (action === 'route') analytics.event('market_route')
    else analytics.event('market_partner_visit', { destination: action })
    void selectMarketOffer(offer.id).then(({selectionCount}) => {
      queryClient.setQueryData<MarketOffer>(['market-detail',offer.id],current =>
        current && {...current,selectionCount:Math.max(current.selectionCount ?? 0,selectionCount)})
    }).catch(() => { /* A statistics failure must not interrupt the offer action. */ })
  }
  function recordLink(event:MouseEvent<HTMLAnchorElement>, action:'route' | 'beeline' | 'partner') {
    if (event.button===0 || event.button===1) recordSelection(action)
  }
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(promo)
      setCopied('Промокод скопирован')
      if (!cabinetPreview) analytics.event('market_code_copy')
    } catch { setCopied('Выделите промокод и скопируйте вручную') }
  }
  return <article className="market-page__content">
    <header className="market-page__hero">
      {artwork !== offer.image ? <div className="market-page__art market-page__art-frame">
        <img className="market-hd-art" src={artwork} alt=""/>
      </div> : artwork ? <img className="market-page__art" src={artwork} alt="" data-creative={!!source || offer.offer.layout==='artwork'}/>
        : <div className="market-page__art market-page__art--empty" aria-hidden="true"><Ticket size={52} strokeWidth={1.4}/></div>}
      <div className="market-page__intro">
        <div className="catalog-offer__brand">
          {offer.logo && <img src={offer.logo} width="32" height="32" alt=""/>}{brand}
        </div>
        <h1 className={benefit.length>15 ? 'is-long' : undefined}>{priceText(benefit)}</h1>
        {summaryCondition && <p className="market-page__condition">{priceText(summaryCondition)}</p>}
        {(validity || (!source && online)) && <div className="market-page__meta">
          {validity && <span><CalendarDays size={16} aria-hidden="true"/>{validity}</span>}
          {!source && online && <span><Globe size={16} aria-hidden="true"/>Онлайн</span>}
        </div>}
      </div>
    </header>
    <div className="market-page__body">
      {createElement('bl-offer-selections', {
        'offer-id': offer.id, count: offer.selectionCount,
        preview: import.meta.env.VITE_MARKET_SAMPLE_SELECTIONS === 'false' ? undefined : '',
      })}
      {(source || website || promo) && <div className="market-page__actions">
        {source && <SubscriberBadge id="market-subscriber-badge"/>}
        {promo && revealed && <div className="market-page__code ym-hide-content" aria-live="polite">{promo}</div>}
        {promo && <button className="bl-btn bl-btn--primary" onClick={revealed ? copyCode : ()=>{
          setRevealed(true); recordSelection('reveal')
        }}>{revealed ? 'Скопировать промокод' : 'Показать промокод'}</button>}
        {source && <a className="bl-btn bl-btn--primary" href={source.url} target="_blank" rel="noopener noreferrer sponsored" aria-describedby="market-subscriber-badge market-login-hint"
          onClick={event=> { recordLink(event,'beeline'); }} onAuxClick={event=> { recordLink(event,'beeline'); }}>Получить на сайте билайна<ArrowUpRight size={18} aria-hidden="true"/></a>}
        {website && <a className={'bl-btn '+(promo ? '' : 'bl-btn--primary')} href={website} target="_blank" rel="noopener noreferrer sponsored"
          onClick={event=> { recordLink(event,'partner'); }} onAuxClick={event=> { recordLink(event,'partner'); }}>На сайт партнёра<ArrowUpRight size={18} aria-hidden="true"/></a>}
        {source && <p className="bl-caption" id="market-login-hint">Для получения понадобится вход на сайте билайна.</p>}
        {copied && <span className="bl-caption" role="status">{copied}</span>}
      </div>}
      {(!source || selected) && !online && addresses.length>0 && <section className="market-page__addresses">
        <h2>где воспользоваться</h2>
        <ul>{addresses.map(address=><li key={address} data-selected={address===selected || undefined}>
          <span className="market-page__place"><MapPin size={16} aria-hidden="true"/>{address}
            {address===selected && <span className="bl-caption market-page__selected-address">Выбранный адрес</span>}
          </span>
          <a className="bl-btn bl-btn--s ym-disable-tracklink" href={`https://yandex.ru/maps/?${new URLSearchParams({rtext:'~'+address,rtt:'pd'}).toString()}`}
            target="_blank" rel="noopener noreferrer" aria-label={'Проложить маршрут — '+address}
            onClick={event=> { recordLink(event,'route'); }} onAuxClick={event=> { recordLink(event,'route'); }}>
            <Navigation size={16} aria-hidden="true"/>Проложить маршрут
          </a>
        </li>)}</ul>
      </section>}
      <button type="button" className="bl-btn market-page__terms-toggle" aria-haspopup="dialog" onClick={()=>{
        termsSheet.current?.showModal()
        if (!cabinetPreview && termsSheet.current?.open) analytics.event('market_terms_open')
      }}>Условия предложения</button>
      <div className="market-page__legal ym-hide-content">
        <p>Реклама · {offer.name || brand}{offer.erid && ' · erid '+offer.erid}</p>
        {source && <p>{source.name} · Данные от {dateLabel(source.fetchedAt)}</p>}
      </div>
    </div>
    <dialog ref={termsSheet} className="market-terms-sheet" aria-labelledby="market-terms-title"
      onClick={event=>{if(event.target===event.currentTarget)termsSheet.current?.close()}}>
      <div className="market-terms-sheet__panel">
        <header><h2 id="market-terms-title">условия предложения</h2>
          <button type="button" className="bl-icon-btn" aria-label="Закрыть условия" autoFocus onClick={()=>termsSheet.current?.close()}><X size={21}/></button>
        </header>
        <h3>{brand} · {priceText(benefit)}</h3>
        {condition && <p>{priceText(condition)}</p>}
        {validity && <p>{validity}</p>}
        {(intro || description) && <section className="market-page__description">
          <h3>описание</h3>
          {intro && (offer.description!==undefined || !description?.text.includes(intro)) && <p>{intro}</p>}
          {description && <TermText section={offer.description===undefined ? description : {...description,text:''}}/>}
        </section>}
        {source && <SourceTerms sections={source.sections.filter(section=>section!==description)}/>}
      </div>
    </dialog>
  </article>
}

function staffReturnPath() {
  if(document.referrer) {
    const referrer=new URL(document.referrer)
    if(referrer.origin===window.location.origin && /^\/app\/staff(?:\/|$)/.test(referrer.pathname)) {
      return referrer.pathname+referrer.search
    }
  }
  return '/app/staff'
}

export default function MarketOfferPage() {
  const {id=''} = useParams()
  useMarketReferral(id)
  const location = useLocation()
  const state = location.state as {
    fromLanding?: boolean
    surface?: 'brands' | 'promo' | 'day'
    fromCampaign?: boolean
    partnerPreview?: boolean
    fromStaff?: boolean
    fromCatalog?: boolean
    fromAssistant?: boolean
    fromMap?: boolean
    fromBookmarks?: boolean
    fromNearby?: string
    selectedAddress?: string
  } | null
  const fromAssistant = state?.fromCatalog && state.fromAssistant
  const fromMap = state?.fromCatalog && state.fromMap
  const fromBookmarks = state?.fromCatalog && state.fromBookmarks
  const fromNearby = state?.fromCatalog && typeof state.fromNearby === 'string' ? state.fromNearby : ''
  const surface = fromAssistant ? 'search' : fromBookmarks ? 'bookmarks' : fromMap || fromNearby ? 'nearby'
    : state?.fromLanding ? 'landing' : state?.fromCatalog ? state.surface ?? 'catalog' : 'direct'
  const navigate = useNavigate()
  const {hash,pathname,search}=location
  const partnerPreview=hash===partnerPreviewHash || state?.partnerPreview===true
  const staffPreview=hash===staffPreviewHash
  const cabinetPreview=partnerPreview || staffPreview
  // Фрагмент работает и в новой вкладке. Для копирования оставляем в адресной строке ссылку клиента.
  useEffect(()=>{
    if(hash===partnerPreviewHash)void navigate({pathname,search},{
      replace:true,state:{partnerPreview:true,fromCampaign:state?.fromCampaign},preventScrollReset:true,
    })
  },[hash,pathname,search,navigate,state?.fromCampaign])
  const main = useRef<HTMLElement>(null)
  useEffect(()=>{main.current?.focus({preventScroll:true})},[id])
  const detail = useQuery({queryKey:['market-detail',id],
    queryFn:({signal})=>marketRequest<MarketOffer>('/offers/'+encodeURIComponent(id),signal),refetchInterval:15_000,staleTime:0,retry:false,gcTime:0})
  return <main className="market-page" ref={main} tabIndex={-1}>
    <div className="market-page__toolbar">
      <Link className="market-page__back" to={staffPreview ? staffReturnPath() : partnerPreview ? '/app/campaigns' : fromNearby || (fromAssistant ? '/market/?view=search' : fromBookmarks ? '/market/?view=bookmarks' : fromMap ? '/market/?view=map' : '/market/')} onClick={event=>{
        const fromPreviousPage=staffPreview ? state?.fromStaff : state?.fromCatalog || state?.fromCampaign
        if (fromPreviousPage && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
          event.preventDefault(); void navigate(-1)
        }
      }}><ArrowLeft size={18} aria-hidden="true"/>{cabinetPreview ? 'В кабинет' : fromNearby ? 'В раздел «Рядом»' : fromAssistant ? 'К диалогу beeGPT' : fromBookmarks ? 'В избранное' : fromMap ? 'К карте' : 'В каталог'}</Link>
      {!detail.error && detail.data && <OfferBookmarkButton id={id} cabinetPreview={cabinetPreview}/>}
    </div>
    {cabinetPreview && <p className="market-page__partner-preview" role="status">{staffPreview ? 'Служебный просмотр. Просмотры и действия не попадут в статистику.' : 'Вы открыли предложение из кабинета. Этот просмотр и ваши клики не попадут в статистику.'}</p>}
    {detail.error ? <h1 className="bl-h3" role="alert">{detail.error.message}</h1> : detail.data
      ? <OfferContent key={id} cabinetPreview={cabinetPreview} offer={detail.data} surface={surface} selectedAddress={fromNearby && typeof state?.selectedAddress === 'string' ? state.selectedAddress : undefined}/>
      : <p role="status">Загружаем предложение…</p>}
  </main>
}
