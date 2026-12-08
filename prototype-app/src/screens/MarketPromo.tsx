import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router'
import { beelineOffers, marketArtworkUrl } from '../../shared/beeline-benefits'
import { catalogFields } from '../../shared/market-catalog'
import { marketOfferPath, type MarketOffer } from '../../shared/market'
import { promoDay } from '../../shared/mvp-promo'
import { marketValidity, priceText, summaryFor } from './BenefitCard'
import { MobilePromoCreative } from './CreativePlacementPreview'
import { useOfferExposure } from './OfferExposure'
import './market-promo.css'

const featuredArt = new Set([2725,3027,3183,4339,4263])
const importedById = new Map(beelineOffers.map(offer=>[offer.id,offer]))

function hasPartnerUrl(value: string) {
  try {
    const url = new URL(value)
    return (url.protocol==='https:' || url.protocol==='http:') && !url.username && !url.password
  } catch {
    return false
  }
}

function artworkMatchesOffer(offer: MarketOffer) {
  if (!offer.source) return offer.creativeFormat==='mobile-promo' || offer.offer.layout!=='artwork'
  const original = importedById.get(offer.id)
  if (!original?.source || original.image!==offer.image || original.offer.until!==offer.offer.until
      || original.source.url!==offer.source.url || original.source.validity!==offer.source.validity) return false
  const expected = catalogFields(original)
  const published = catalogFields(offer)
  return expected.brand===published.brand && expected.benefit===published.benefit
    && expected.condition===published.condition && expected.description===published.description
}

export function featuredMarketOffers(offers: MarketOffer[]) {
  const found = new Map<string, MarketOffer>()
  const today = promoDay()
  for (const offer of offers) {
    const {until,promo} = offer.offer
    const end = new Date(until+'T12:00:00Z')
    if (found.has(offer.id) || !offer.image || !/^\d{4}-\d{2}-\d{2}$/.test(until) || until<today
        || end.toJSON()?.slice(0,10)!==until || !summaryFor(offer).benefit.trim() || !artworkMatchesOffer(offer)) continue
    const hasAction = hasPartnerUrl(offer.source?.url ?? '') || hasPartnerUrl(offer.website)
      || Boolean(promo.trim()) || (!offer.online && offer.addresses.some(address=>address.trim()))
    if (hasAction) found.set(offer.id,offer)
    if (found.size===3) break
  }
  return [...found.values()]
}

function MarketPromoSlide({offer,active,onNavigate}:{offer:MarketOffer;active:boolean;onNavigate:(element:HTMLAnchorElement)=>void}) {
  const exposure = useOfferExposure(offer.id,!offer.source && !offer.id.startsWith('near-'))
  const {brand,benefit,condition} = summaryFor(offer)
  const artId = Number(offer.id.split('-').at(-1))
  const image = marketArtworkUrl(offer)
  const linkId = 'market-promo-'+offer.id
  const mobileCreative = offer.creativeFormat==='mobile-promo'
  return <article ref={exposure.ref} className="market-promo__slide" data-mobile-creative={mobileCreative || undefined}
    data-promo-art={offer.source && featuredArt.has(artId) ? artId : undefined}>
    <Link id={linkId} className="market-promo__link" to={marketOfferPath(offer.id)+exposure.fragment}
      tabIndex={active ? undefined : -1} state={{fromCatalog:true}}
      onClick={event=>{
        exposure.click()
        if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onNavigate(event.currentTarget)
      }} onAuxClick={event=>{if(event.button===1) exposure.click()}}>
      {mobileCreative ? <MobilePromoCreative offer={offer}/> : <>
      <div className="market-promo__copy">
        <p className="market-promo__brand">подарки и акции · {brand}</p>
        <h2 className="market-promo__title">{priceText(benefit)}</h2>
        {condition && <p className="market-promo__condition">{priceText(condition)}</p>}
        <span className="market-promo__action">Подробнее <ArrowUpRight size={16} aria-hidden="true"/></span>
        <p className="market-promo__date">{marketValidity(offer)}</p>
        <p className="market-promo__legal">{offer.source ? 'Реклама · Для абонентов билайна' : 'Реклама'}{offer.erid && ' · erid '+offer.erid}</p>
      </div>
      <div className="market-promo__art">
        <img className={image !== offer.image ? 'market-promo__image market-hd-art' : 'market-promo__image'}
          src={image} alt="" draggable={false}/>
      </div>
      </>}
    </Link>
  </article>
}

export function MarketPromo({offers,activeId,onActiveChange,onNavigate,suspended=false}:{
  offers:MarketOffer[];activeId:string;onActiveChange:(id:string)=>void;onNavigate:(element:HTMLAnchorElement)=>void
  suspended?:boolean
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const [reduced,setReduced] = useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [playing,setPlaying] = useState(true)
  const [hovering,setHovering] = useState(false)
  const current = Math.max(0,offers.findIndex(offer=>offer.id===activeId))
  const offerKeys = offers.map(offer=>offer.id).join(',')
  const activeIndex = useRef(current)
  activeIndex.current = current

  useLayoutEffect(()=>{
    viewport.current?.scrollTo({left:viewport.current.clientWidth*activeIndex.current,behavior:'instant'})
  },[offerKeys])

  useEffect(()=>{
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReduced(preference.matches)
    sync()
    preference.addEventListener('change',sync)
    return () => preference.removeEventListener('change',sync)
  },[])

  const count = offers.length
  useEffect(()=>{
    const element = viewport.current
    if (!element || count<2 || !playing || reduced || hovering || suspended) return
    let timer:number | undefined
    let inView = !window.IntersectionObserver
    function sync() {
      window.clearInterval(timer)
      if (!element || !inView || document.hidden) return
      timer = window.setInterval(()=>{
        if (document.hidden || document.querySelector('dialog[open]')) return
        const next = (activeIndex.current+1) % count
        element.scrollTo({left:element.clientWidth*next,behavior:next===0 ? 'instant' : 'smooth'})
      },5000)
    }
    const observer = window.IntersectionObserver && new IntersectionObserver(([entry])=>{
      inView = entry.intersectionRatio>=0.35
      sync()
    },{threshold:0.35})
    observer?.observe(element)
    sync()
    document.addEventListener('visibilitychange',sync)
    return ()=>{
      observer?.disconnect()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange',sync)
    }
  },[count,offerKeys,playing,reduced,hovering,suspended])

  if (!offers.length) return null

  function goTo(index: number) {
    const target = offers[index]
    const element = viewport.current
    if (!target || !element) return
    element.scrollTo({left:element.clientWidth*index,behavior:reduced ? 'instant' : 'smooth'})
  }

  function handleKeys(event:KeyboardEvent<HTMLElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const target = {ArrowLeft:current-1,ArrowRight:current+1,Home:0,End:offers.length-1}[event.key]
    if (target===undefined) return
    event.preventDefault()
    setPlaying(false)
    goTo(Math.max(0,Math.min(target,offers.length-1)))
  }

  return <section className="market-promo" aria-label="Подборка предложений" aria-roledescription="карусель" onKeyDown={handleKeys}
    onPointerEnter={event=>{if (event.pointerType==='mouse') setHovering(true)}}
    onPointerLeave={()=>setHovering(false)}
    onFocusCapture={()=>setPlaying(false)}
    onPointerDownCapture={()=>setPlaying(false)}>
    <div className="market-promo__viewport" ref={viewport}
      onWheel={event=>{if (Math.abs(event.deltaX)>Math.abs(event.deltaY) || event.shiftKey) setPlaying(false)}}
      onScroll={event=>{
      const {clientWidth,scrollLeft} = event.currentTarget
      if (!clientWidth) return
      const visible = offers[Math.round(scrollLeft/clientWidth)]
      if (visible && visible.id!==activeId) onActiveChange(visible.id)
    }}>
      <div className="market-promo__track">
        {offers.map((offer,index)=><MarketPromoSlide key={offer.id} offer={offer} active={index===current} onNavigate={onNavigate}/>)}
      </div>
    </div>
    {offers.length>1 && <div className="market-promo__controls">
      <button type="button" className="market-promo__arrow" aria-label="Предыдущее предложение" aria-disabled={current===0}
        onClick={()=>goTo(current-1)}><ArrowLeft size={18} aria-hidden="true"/></button>
      <div className="market-promo__dots" role="group" aria-label="Выбрать предложение в подборке">
        {offers.map((offer,index)=><button type="button" className="market-promo__dot" key={offer.id}
          aria-label={(index+1)+' из '+offers.length+' · '+summaryFor(offer).brand} aria-pressed={index===current} onClick={()=>goTo(index)}/>)}
      </div>
      <button type="button" className="market-promo__arrow" aria-label="Следующее предложение" aria-disabled={current===offers.length-1}
        onClick={()=>goTo(current+1)}><ArrowRight size={18} aria-hidden="true"/></button>
    </div>}
  </section>
}
