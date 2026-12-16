import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { marketArtworkUrl } from '../../shared/beeline-benefits'
import { marketOfferPath, type MarketOffer } from '../../shared/market'
import { promoDay } from '../../shared/mvp-promo'
import { offerAge, OfferDisclosure, priceText, summaryFor } from './BenefitCard'
import { useOfferExposure } from './OfferExposure'
import './market-day-offers.css'

const dateLabel = new Intl.DateTimeFormat('ru-RU',{day:'numeric', month:'long', timeZone:'Europe/Moscow'})

function dayOrder(id:string,day:string) {
  let rank = 2166136261
  for (const char of day+':'+id) rank = Math.imul(rank ^ char.charCodeAt(0),16777619)
  return rank>>>0
}

function selectDayOffers(offers:MarketOffer[],day:string) {
  const candidates = offers.filter(offer=>{
    const until = offer.offer.until
    // У импорта бывает подпись «до 30 ноября» без года. Для продвижения на конкретную дату нужен точный срок.
    if (offer.source && !until && offer.source.validity) return false
    return (!until || until>=day) && !!summaryFor(offer).benefit.trim()
  }).map(offer=>({offer, rank:dayOrder(offer.id,day)}))
  candidates.sort((a,b)=>a.rank-b.rank || a.offer.id.localeCompare(b.offer.id))
  const brands = new Set<string>()
  const chosen:MarketOffer[] = []
  for (const {offer} of candidates) {
    const brand = summaryFor(offer).brand.trim().toLocaleLowerCase('ru')
    if (!brand || brands.has(brand)) continue
    brands.add(brand)
    chosen.push(offer)
    if (chosen.length===5) break
  }
  return chosen
}

type Navigate = (element:HTMLAnchorElement)=>void

function DayOffer({offer,onNavigate}:{offer:MarketOffer;onNavigate:Navigate}) {
  const {brand,benefit,condition} = summaryFor(offer)
  // Некоторые публикации хранят число и единицу («300» + «баллов X5…») в разных полях.
  const unit = /^\d[\d\s]*$/.test(benefit) && condition.match(/^(?:балл(?:а|ов)?|бонус(?:а|ов)?|руб(?:ль|ля|лей))(?=\s|$)/iu)?.[0]
  const title = unit ? benefit+' '+unit : benefit
  const exposure = useOfferExposure(offer.id,!offer.source && !offer.id.startsWith('near-'))
  const [failedPicture,setFailedPicture] = useState('')
  const picture = offer.logo || marketArtworkUrl(offer)
  const age = offerAge(condition)
  return <article ref={exposure.ref} className="market-day__card">
    <Link id={'market-day-'+offer.id} className="market-day__link" to={marketOfferPath(offer.id)+exposure.fragment}
      state={{fromCatalog:true, surface:'day'}} aria-label={brand+' — '+title}
      onClick={event=>{
        exposure.click()
        if (event.button===0 && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) onNavigate(event.currentTarget)
      }} onAuxClick={event=>{if (event.button===1) exposure.click()}}>
      <span className="market-day__art" aria-hidden="true">
        {picture && picture!==failedPicture
          ? <img src={picture} alt="" width="104" height="104" loading="lazy" onError={()=> { setFailedPicture(picture); }}/>
          : brand.slice(0,1)}
      </span>
      <span className="market-day__benefit">{priceText(title)}</span>
      <span className="market-day__brand">{brand}</span>
      <span className="market-day__action">{offer.source || offer.offer.promo ? 'забрать' : 'подробнее'}</span>
    </Link>
    <div className="market-day__legal">
      {age && <span>{age}+</span>}
      <OfferDisclosure offer={offer} brand={brand} demoLabel="Демо · Хамовники"/>
    </div>
  </article>
}

export function MarketDayOffers({offers,onNavigate}:{offers:MarketOffer[];onNavigate:Navigate}) {
  const [day,setDay] = useState(()=>promoDay())
  useEffect(()=>{
    const sync = () => { setDay(promoDay()); }
    const midnight = Date.parse(day+'T00:00:00+03:00')+86_400_000
    const timer = window.setTimeout(sync,Math.max(1,midnight-Date.now()))
    document.addEventListener('visibilitychange',sync)
    return ()=>{
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange',sync)
    }
  },[day])
  const selected = useMemo(()=>selectDayOffers(offers,day),[offers,day])
  if (!selected.length) return null
  return <section className="market-day" aria-labelledby="market-day-title">
    <header className="market-day__heading">
      <h2 id="market-day-title">акции дня</h2>
      <time dateTime={day}>{dateLabel.format(new Date(day+'T12:00:00Z'))}</time>
    </header>
    <div className="market-day__rail" onFocusCapture={event=>{
      // При возврате из билета каталог восстанавливает фокус и вертикальную позицию отдельно.
      if (event.target.closest('[popover]')) return
      const rail=event.currentTarget, bounds=rail.getBoundingClientRect(), card=event.target.getBoundingClientRect()
      if (card.left<bounds.left) rail.scrollBy({left:card.left-bounds.left,behavior:'instant'})
      else if (card.right>bounds.right) rail.scrollBy({left:card.right-bounds.right,behavior:'instant'})
    }}>{selected.map(offer=><DayOffer key={offer.id} offer={offer} onNavigate={onNavigate}/>)}</div>
  </section>
}
