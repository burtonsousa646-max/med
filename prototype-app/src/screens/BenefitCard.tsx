import { beelineCatalogSummary, marketArtworkUrl } from '../../shared/beeline-benefits'
import { Info, Ticket, X } from 'lucide-react'
import { useId } from 'react'
import { catalogFields, priceText } from '../../shared/market-catalog'
import { marketOfferPath, type MarketOffer } from '../../shared/market'
import { useOfferExposure } from './OfferExposure'
import { Link } from 'react-router'
import { SubscriberBadge } from '../ui'
import './benefit-card.css'
import './creative-placement-preview.css'

type Summary = {brand:string; benefit:string; condition:string}
const dateFormat = new Intl.DateTimeFormat('ru-RU', {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'})

export function marketValidity(offer: MarketOffer) {
  const until = offer.offer.until
  const date = new Date(until+'T12:00:00Z')
  if (until && date.toJSON()?.slice(0,10) === until) return 'До '+dateFormat.format(date)
  const text = offer.source?.validity?.trim() ?? ''
  return text.charAt(0).toUpperCase()+text.slice(1)
}

export { priceText }
export function summaryFor(card: MarketOffer): Summary {
  if (!card.catalog && card.source) {
    const snapshot = beelineCatalogSummary(card)
    if (snapshot) return snapshot
  }
  return catalogFields(card)
}

export function offerAge(condition:string) {
  return condition.match(/(?:^|[^0-9])(0|6|12|16|18)\+(?=\s|[,.!?;)]|$)/u)?.[1]
}

export function OfferDisclosure({offer,brand,demoLabel='Демо'}:{offer:MarketOffer;brand:string;demoLabel?:string}) {
  const adId = useId() + '-advertiser'
  if (offer.id.startsWith('near-')) return <span className="catalog-offer__disclosure">{demoLabel}</span>
  const validity = marketValidity(offer)
  return <>
    <button type="button" className="catalog-offer__disclosure" popoverTarget={adId}
      aria-label={'Реклама · сведения о рекламодателе · '+brand} aria-haspopup="dialog">
      Реклама <Info size={12} aria-hidden="true"/>
    </button>
    <div id={adId} popover="auto" className="catalog-offer__ad" role="dialog" aria-label="Сведения о рекламе">
      <button type="button" popoverTarget={adId} popoverTargetAction="hide" aria-label="Закрыть сведения о рекламе"><X size={18}/></button>
      <strong>рекламодатель</strong>
      <p>{offer.name || brand}</p>
      <p>{'Реклама'+(offer.erid ? ' · erid '+offer.erid : '')}</p>
      {validity && <p>{validity}</p>}
      {offer.source && <SubscriberBadge/>}
    </div>
  </>
}

export function BenefitCard({offer,onNavigate,onPreview,grouped=false,placement='catalog'}:{
  offer:MarketOffer; onNavigate?:(id:string)=>void; onPreview?:()=>void; grouped?:boolean; placement?:'catalog'|'bookmarks'
}) {
  const {brand,benefit,condition} = summaryFor(offer)
  const image = marketArtworkUrl(offer)
  const exposure=useOfferExposure(offer.id,!!onNavigate && !offer.source && !offer.id.startsWith('near-'))
  const Heading = grouped ? 'h3' : 'h2'
  const age = offerAge(condition)
  const shortCondition = condition.replace(/(?:^|,\s*|\s*·\s*|\s*\(\s*|\s+)(?:0|6|12|16|18)\+\)?[.!]?\s*$/u, '').trim()
  return <article ref={exposure.ref} className={'catalog-offer near-card' + (offer.source ? ' market-source' : '')}>
    {offer.image ? <div className="catalog-offer__art" data-layout={offer.offer.layout} data-mobile-creative={offer.creativeFormat==='mobile-promo' || undefined}
      data-hd={image !== offer.image || undefined}
      style={offer.source && /^\/img\/beeline-benefits\/[\w.-]+\.(?:png|jpg)(?:\?v=[\w-]+)?$/.test(image) ? {borderImageSource:'url("'+image+'")'} : undefined}>
      <img className={image !== offer.image ? 'market-hd-art' : undefined} src={image} alt="" loading="lazy"/>
    </div> : <div className="catalog-offer__placeholder" aria-hidden="true"><Ticket size={32}/></div>}
    <div className="catalog-offer__copy">
      <div className="catalog-offer__main">
        <Heading className="catalog-offer__benefit">{priceText(benefit)}</Heading>
        {shortCondition && <p>{priceText(shortCondition)}</p>}
      </div>
      <div className="catalog-offer__foot">
        <span className="catalog-offer__brand">
          {offer.logo && <img src={offer.logo} alt="" width="16" height="16"/>}
          <span>{brand}</span>
        </span>
        {age && <span className="catalog-offer__age">{age}+</span>}
        <OfferDisclosure offer={offer} brand={brand}/>
      </div>
      {onNavigate ? <Link className="catalog-offer__link" id={(placement==='bookmarks' ? 'market-bookmark-' : 'market-card-')+offer.id}
        to={marketOfferPath(offer.id)+exposure.fragment} state={{fromCatalog:true,fromBookmarks:placement==='bookmarks'}}
        onClick={event=>{exposure.click(); if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onNavigate(offer.id)}}
        onAuxClick={event=>{if(event.button===1)exposure.click()}} aria-label={'Подробнее: '+brand+' — '+benefit}/> :
        onPreview && <button className="catalog-offer__link" type="button" aria-label={'Условия акции · '+brand} aria-haspopup="dialog" onClick={onPreview}/>}
    </div>
  </article>
}

export function MarketCardPreview({offer,advertiser,onPreview}:{offer:MarketOffer;advertiser?:string;onPreview?:()=>void}) {
  return <figure className="market-card-preview">
    <BenefitCard offer={offer} onPreview={onPreview}/>
    {advertiser && <figcaption>Рекламодатель · {advertiser}</figcaption>}
  </figure>
}
