import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Link, Navigate, useLocation, useNavigate, useOutlet, useSearchParams } from 'react-router'
import { CreditCard, LayoutGrid, MonitorSmartphone, Shapes, ShoppingBag, type LucideIcon } from 'lucide-react'
import { Brand, Chip } from '../ui'
import { CATS } from '../creative'
import { analytics } from '../analytics'
import { MarketDayOffers } from './MarketDayOffers'
import { MarketBookmarks, MarketDock } from './MarketBookmarks'
import { MarketBrandShelf, MarketPreferencesPanel, matchesMarketInterest, useMarketPreferences } from './MarketPreferences'
import { MarketAssistant, MarketAssistantLauncher } from './MarketDiscovery'
import { DistrictMap } from './DistrictMap'
import { distanceText, districtPoint, inRadius } from './market-nearby'
import { partnerDemo } from './mvp-demo'
import { marketRequest } from './market-request'
import { OfferExposureScope, OfferExposureHidden } from './OfferExposure'
import { PublishedNearby } from './PublishedNearby'
import { BenefitCard, summaryFor } from './BenefitCard'
import { featuredMarketOffers, MarketPromo } from './MarketPromo'
import { PartnerCall } from './partner-call/PartnerCall'
import { marketOfferPath } from '../../shared/market'
import type { operations } from '../api.gen'
import './market-catalog.css'
import './market-desktop.css'

type Page = Omit<operations['listMarketOffers']['responses'][200]['content']['application/json'], 'categories'> & { categories?: Record<string, number> }
type PersonalView = 'search' | 'interests' | 'brands' | 'bookmarks'
type MarketRouteState = { fromCityButton?: boolean; fromMapPreview?: boolean; marketPanel?: PersonalView; openedNearby?: boolean }
function listPage(category: string, radius: number, offset: number, signal: AbortSignal) {
  const params = new URLSearchParams({category, radius: String(radius), offset: String(offset)})
  return marketRequest<Page>(`/offers?${params.toString()}`, signal)
}
const catalogCategories: Record<string,[string,LucideIcon]> = {
  shopping:['Покупки и подарки',ShoppingBag], ...CATS, finance:['Финансы и страхование',CreditCard],
  digital:['Цифровые сервисы',MonitorSmartphone], other:['Другие',Shapes],
}
const countFormat = new Intl.PluralRules('ru-RU')
function offerCount(total:number) {
  const form = countFormat.select(total)
  return `${total} ${form==='one' ? 'предложение' : form==='few' ? 'предложения' : 'предложений'}`
}
export default function Market() {
  const [category,setCategory] = useState('')
  const [params,setParams] = useSearchParams()
  const [activePromoId,setActivePromoId] = useState('')
  const [nearbyCity,setNearbyCity] = useState('')
  const [nearbyPosition,setNearbyPosition] = useState<{latitude:number;longitude:number} | null>(null)
  const [geoRadius,setGeoRadius] = useState(0)
  const nearbyRow = useRef('')
  const location = useLocation()
  const { pathname } = location
  const routeState = location.state as MarketRouteState | null
  const navigate = useNavigate()
  const mapScope = category
  const mapState = useRef<{scope: string; value: object} | undefined>(undefined)
  const mapOpen = partnerDemo && params.get('view') === 'map'
  const nearbyOpen = !partnerDemo && params.get('view') === 'nearby'
  const cityOpen = partnerDemo && params.get('panel') === 'city'
  const fromCenter = partnerDemo && !nearbyPosition && params.get('origin') === 'hamovniki'
  const radiusParam=Number(params.get('radius'))
  const radius=fromCenter && [500,1000,3000].includes(radiusParam) ? radiusParam : 0
  function changeCity(open:boolean) {
    if (open === cityOpen) return
    if (!open && routeState?.fromCityButton) {
      void navigate(-1)
      return
    }
    const next = new URLSearchParams(params)
    if (open) next.set('panel','city')
    else next.delete('panel')
    setParams(next,{replace:!open,preventScrollReset:true,state:open ? {...routeState,fromCityButton:true} : routeState})
  }
  function changeArea(value:number, map:boolean, center=fromCenter) {
    const next=new URLSearchParams(params)
    if (center && value) next.set('radius',String(value))
    else next.delete('radius')
    if (map) next.set('view','map')
    else next.delete('view')
    if (center) next.set('origin','hamovniki')
    else next.delete('origin')
    if (mapOpen && !map && routeState?.fromMapPreview) {
      void navigate(-1)
      return
    }
    const opening = map && !mapOpen
    setParams(next,{replace:!opening, preventScrollReset:true, state:opening ? {...routeState,fromMapPreview:true} : routeState})
  }
  const prefs = useMarketPreferences(partnerDemo ? 'demo' : 'main')
  const [starter,setStarter] = useState<{text:string}|null>(null)
  const searchTrigger = useRef('market-assistant-launch')
  function changePanel(view:PersonalView,open:boolean,prompt?:string) {
    if (view === 'search' && open) {
      searchTrigger.current = document.activeElement?.id || 'market-assistant-launch'
      setStarter(prompt ? {text:prompt} : null)
    }
    if (!open && routeState?.marketPanel === view) {
      void navigate(-1)
      return
    }
    const next = new URLSearchParams(params)
    if (open) next.set('view',view)
    else next.delete('view')
    setParams(next, {replace:!open, preventScrollReset:true,
      state:open ? {...routeState,marketPanel:view} : routeState})
  }
  function changeNearby(open:boolean) {
    nearbyRow.current = ''
    if (!open && routeState?.openedNearby) {
      void navigate(-1)
      return
    }
    const next = new URLSearchParams(params)
    if (open) next.set('view','nearby')
    else next.delete('view')
    setParams(next,{replace:!open,preventScrollReset:true,state:open ? {openedNearby:true} : undefined})
  }
  const legacyId = params.get('offer')
  const detail = useOutlet()
  const assistantOpen = !detail && params.get('view') === 'search'
  const view = params.get('view')
  const bookmarksOpen = !detail && view === 'bookmarks'
  const initialIntro = !detail && !legacyId && !view && !params.has('panel') && !fromCenter && !prefs.seenInterests
  const preferencesView = !detail && (view === 'interests' || view === 'brands') ? view : initialIntro ? 'interests' : null
  const hasOverlay = assistantOpen || bookmarksOpen || !!preferencesView || mapOpen || nearbyOpen || cityOpen
  const panel = detail || legacyId ? null : preferencesView ?? (assistantOpen ? 'search' : bookmarksOpen ? 'bookmarks' : nearbyOpen ? 'nearby' : null)
  const previousPanel = useRef<typeof panel>(null)
  useEffect(() => {
    if (panel && previousPanel.current !== panel) analytics.event('market_panel_view', { surface: panel })
    previousPanel.current = panel
  }, [panel])
  function chooseCategory(key: string, surface: 'catalog' | 'nearby') {
    if (category === key) return
    setCategory(key)
    analytics.event('market_filter', { surface, filter: 'category' })
  }
  const isOfferPage = !!detail
  const position = useRef<{id:string;top:number} | null>(null)
  useLayoutEffect(()=>{
    if (isOfferPage || !position.current) window.scrollTo(0,0)
  },[pathname,isOfferPage])
  const feed = useInfiniteQuery({queryKey:['market',category,radius],initialPageParam:0,placeholderData:keepPreviousData,enabled:!detail && !legacyId,
    queryFn:({pageParam,signal})=>listPage(category,radius,pageParam,signal),
    getNextPageParam:(last,_all,offset)=>last.more ? offset+last.items.length : undefined,refetchInterval:15_000,staleTime:0})
  const currentPages = feed.data?.pages
  const items = useMemo(() => currentPages?.flatMap(page => page.items), [currentPages])
  // Закладки и выбор брендов относятся ко всей витрине, в том числе при активном фильтре каталога.
  const unfiltered = useInfiniteQuery({queryKey:['market','',0],initialPageParam:0,
    enabled:!!(category || radius) && !detail && !legacyId,
    queryFn:({pageParam,signal})=>listPage('',0,pageParam,signal),
    getNextPageParam:(last,_all,offset)=>last.more && last.items.length ? offset+last.items.length : undefined,
    staleTime:15_000,refetchInterval:15_000})
  const base = category || radius || feed.isPlaceholderData ? unfiltered : feed
  const first = base.data?.pages[0]
  const nextOffset = first?.items.length ?? 0
  const needsTail = !!first?.more && nextOffset>0
  const tail = useQuery({queryKey:['market','personal-remainder',nextOffset],enabled:needsTail && !detail && !legacyId,
    queryFn:async ({signal})=>{
      const rest:Page['items']=[]
      for (let offset=nextOffset; ; offset=nextOffset+rest.length) {
        const page=await listPage('',0,offset,signal)
        rest.push(...page.items)
        if (!page.more || !page.items.length) return rest
      }
    },retry:false,staleTime:15_000,refetchInterval:15_000})
  const allOffers = useMemo(()=>{
    const offers = (first?.items ?? []).concat(needsTail ? tail.data ?? [] : [])
    return [...new Map(offers.map(offer=>[offer.id,offer])).values()]
  },[first,needsTail,tail.data])
  const scopeOffers = useMemo(()=>inRadius(category ? allOffers.filter(o=>o.group===category) : allOffers,radius),[allOffers,category,radius])
  const sourceLoading = base.isPending || (needsTail && tail.isPending)
  const sourceError = base.isError || (needsTail && tail.isError)
  function retryCatalog() {
    void base.refetch()
    if (needsTail) void tail.refetch()
  }
  const pages = feed.data?.pages
  async function loadMore() {
    const next = await feed.fetchNextPage()
    if (!next.isFetchNextPageError && (next.data?.pages.at(-1)?.items.length ?? 0) > 0 &&
        (next.data?.pages.length ?? 0) > (pages?.length ?? 0)) analytics.event('market_more', { surface: 'catalog' })
  }
  const counts: Record<string,number> = pages?.[0]?.categories ?? {}
  // A previously deployed feed may not include category totals yet.
  if (pages && !pages[0]?.categories) {
    for (const page of pages) for (const offer of page.items) counts[offer.group] = (counts[offer.group] ?? 0)+1
  }
  const sections = Object.entries(catalogCategories).filter(([key])=>counts[key] || category===key)
    .map(([key,[name,Icon]])=>({key,label:name.charAt(0).toUpperCase()+name.slice(1),Icon}))
  const preferred = new Set(allOffers.filter(o=>prefs.brands.includes(summaryFor(o).brand) || matchesMarketInterest(o,prefs.interests)).map(o=>o.group))
  const rankedSections = [...sections].sort((a,b)=>Number(preferred.has(b.key))-Number(preferred.has(a.key)))
  const showPromo = !category && !radius
  const promo = showPromo && !feed.error && !feed.isPlaceholderData
    ? featuredMarketOffers(pages?.flatMap(page=>page.items) ?? []) : []
  useLayoutEffect(()=>{
    const last = position.current
    if (!last || isOfferPage || feed.isPending || feed.isPlaceholderData) return
    const control = document.getElementById(last.id)
    const fallback = document.getElementById('market-heading')
    const target = control ?? fallback
    if (last.id !== 'market-nearby') target?.focus({preventScroll:true})
    if (control) window.scrollTo(0,last.top)
    else fallback?.scrollIntoView()
    position.current = null
  },[isOfferPage,feed.isPending,feed.isPlaceholderData])
  const rememberControl = (id:string)=>{position.current={id,top:window.scrollY}}
  const rememberCard = (id:string)=> { rememberControl('market-card-'+id); }
  if (!detail && legacyId) {
    const rest = new URLSearchParams(params)
    rest.delete('offer')
    return <Navigate replace to={{pathname:marketOfferPath(legacyId),search:rest.toString()}}/>
  }
  return <div className="bl-page near market-page-shell">
    <header className="bl-header market-header">
      <Brand to="/market/" onClick={event=>{
        if (event.button!==0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
        position.current=null
        setCategory(''); setNearbyCity(''); setNearbyPosition(null)
        window.scrollTo(0,0)
      }}/>
      <nav className="market-header__nav" aria-label="Меню маркета">
        <Link className="bl-btn bl-btn--ghost" to="/" onClick={()=> { analytics.event('market_signup_click', { source: 'header', destination: 'landing' }); }}>Стать партнёром</Link>
        <Link className="bl-btn bl-btn--s" to="/app/" onClick={()=> { analytics.event('market_login_click', { source: 'header' }); }}>Личный кабинет</Link>
      </nav>
    </header>
    <OfferExposureScope paused={mapOpen || cityOpen || !!preferencesView}>
      <MarketBookmarks open={bookmarksOpen} offers={allOffers} error={sourceError} loading={sourceLoading}
        onRetry={retryCatalog} onClose={()=> { changePanel('bookmarks',false); }} onAssistant={()=> { changePanel('search',true); }}/>
      <MarketAssistant open={assistantOpen} category={category} radius={radius} offers={scopeOffers}
        brands={prefs.brands} interests={prefs.interests} starter={starter} returnFocusId={searchTrigger.current}
        loading={sourceLoading} error={sourceError} onRetry={retryCatalog} onClose={()=> { changePanel('search',false); }}/>
      <MarketPreferencesPanel view={preferencesView} offers={allOffers} prefs={prefs}
        loading={sourceLoading} error={sourceError} onRetry={retryCatalog}
        onClose={()=>{if (preferencesView && !initialIntro) changePanel(preferencesView,false)}}/>
      {detail ?? <OfferExposureHidden hidden={assistantOpen || bookmarksOpen}>
      <main className="near-main">
        <OfferExposureHidden hidden={nearbyOpen}>
          <MarketPromo suspended={hasOverlay} offers={promo} activeId={activePromoId} onActiveChange={setActivePromoId}
            onNavigate={element=> { rememberControl(element.id); }}/>
        </OfferExposureHidden>
        {import.meta.env.DEV && partnerDemo && !category && <PartnerCall />}
        {showPromo && !sourceError && !sourceLoading && <OfferExposureHidden hidden={nearbyOpen}>
          <MarketDayOffers offers={allOffers} onNavigate={element=> { rememberControl(element.id); }}/>
          <MarketBrandShelf offers={allOffers} brands={prefs.brands} onChoose={()=> { changePanel('brands',true); }} onNavigate={rememberControl}/>
        </OfferExposureHidden>}
        {partnerDemo && <DistrictMap key={mapScope} items={scopeOffers} open={mapOpen} cityOpen={cityOpen} fromCenter={fromCenter} radius={nearbyPosition ? geoRadius : radius}
          position={nearbyPosition} onPosition={setNearbyPosition} onGeoRadius={setGeoRadius}
          loading={sourceLoading}
          error={sourceError}
          initialState={mapState.current?.scope === mapScope ? mapState.current.value : undefined}
          onStateChange={value=>{mapState.current={scope:mapScope,value}}}
          onRetry={retryCatalog}
          onOpenChange={open=> { changeArea(radius,open); }} onCityChange={changeCity}
          onAreaChange={(center,value)=> { changeArea(value,mapOpen,center); }}
          onOffer={id=>{rememberControl('market-nearby'); void navigate(marketOfferPath(id),{state:{fromCatalog:true,fromMap:mapOpen}})}}/>}
        {!partnerDemo &&
          <PublishedNearby open={nearbyOpen} city={nearbyCity} category={category} categories={catalogCategories}
            position={nearbyPosition} onPosition={setNearbyPosition} onCity={setNearbyCity}
            onCategory={key=>{chooseCategory(key,'nearby')}}
            onOpen={()=> { changeNearby(true); }} onClose={()=> { changeNearby(false); }}
            returnTo={'/market/'+(params.size ? '?'+params.toString() : '')} restored={nearbyRow.current}
            onNavigate={key=>{nearbyRow.current=key;rememberControl('market-nearby')}}/>}
        <div className="market-catalog-heading">
          <h1 className="bl-h1 market-catalog-lead" id="market-heading" tabIndex={-1}>предложения</h1>
          <button type="button" className="market-interest-edit" onClick={()=> { changePanel('interests',true); }}>мои интересы</button>
        </div>
        <div className="market-catalog-tools">
          <MarketAssistantLauncher offers={scopeOffers} brands={prefs.brands} interests={prefs.interests}
            suspended={hasOverlay} onOpen={draft=> { changePanel('search',true,draft); }}/>
          <div className="near-scroller market-filters" role="group" aria-label="Категории"
            onFocus={event=>{
              const row=event.currentTarget
              const bounds=row.getBoundingClientRect()
              const chip=event.target.getBoundingClientRect()
              if (chip.right>bounds.right-4) row.scrollLeft+=chip.right-bounds.right+4
              else if (chip.left<bounds.left+4) row.scrollLeft-=bounds.left+4-chip.left
            }}>
            {[{key:'',label:'Всё',Icon:LayoutGrid},...sections].map(({key,label,Icon})=>
              <Chip key={key} on={category===key} onClick={()=>{chooseCategory(key,'catalog')}}>
                <Icon size={18} aria-hidden="true"/>{label}
              </Chip>)}
          </div>
        </div>
        {(feed.isPending || feed.isPlaceholderData) && <p role="status">Загружаем предложения…</p>}
        {feed.error ? <p role="alert">{feed.error.message} <button className="bl-btn" onClick={()=>void feed.refetch()}>Повторить</button></p> :
          items && !feed.isPlaceholderData && <OfferExposureHidden hidden={nearbyOpen}>
            {!items.length && <p className="near-empty" role="status">{radius ? 'В этом радиусе мест нет. Увеличьте радиус или выберите «Везде».' : category ? 'В этой категории пока нет предложений.' : 'Пока нет действующих предложений.'}</p>}
            {radius ? <div className="market-catalog">{items.map(o=>{
              const point = fromCenter ? districtPoint(o.id) : undefined
              return <div key={o.id}>
                {point && <span className="bl-caption">{distanceText(point.distance)}</span>}
                <BenefitCard offer={o} onNavigate={rememberCard}/>
              </div>
            })}</div> :
              <div className="market-sections">{rankedSections.map(({key,label})=>{
                const offers = items.filter(o=>o.group===key).sort((a,b)=>Number(prefs.brands.includes(summaryFor(b).brand))-Number(prefs.brands.includes(summaryFor(a).brand)))
                if (!offers.length) return null
                return <section className="market-section" key={key} aria-labelledby={'market-section-'+key}>
                  <header className="market-section__heading"><h2 id={'market-section-'+key}>{label.charAt(0).toLowerCase()+label.slice(1)}</h2><span>{offerCount(counts[key])}</span></header>
                  <div className="market-catalog">{offers.map(o=><BenefitCard grouped key={o.id} offer={o} onNavigate={rememberCard}/>)}</div>
                </section>
              })}</div>}
            {feed.hasNextPage && <button className="bl-btn" disabled={feed.isFetchingNextPage} onClick={()=>void loadMore()}>Показать ещё</button>}
        </OfferExposureHidden>}
    </main>
    {!hasOverlay && <MarketDock onBookmarks={()=> { changePanel('bookmarks',true); }} onAssistant={()=> { changePanel('search',true); }}/>}
    <footer className="near-foot bl-caption"><span>Реклама. Условия предложений предоставляют партнёры.</span><Link to="/app/?start=campaign" onClick={()=> { analytics.event('market_signup_click', { source: 'footer', destination: 'campaign' }); }}>Разместить предложение</Link></footer>
    </OfferExposureHidden>}</OfferExposureScope>
  </div>
}
