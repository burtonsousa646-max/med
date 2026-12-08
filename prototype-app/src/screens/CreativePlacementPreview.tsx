import { useState, type SyntheticEvent } from 'react'
import { ArrowUpRight, Ticket } from 'lucide-react'
import { marketArtworkUrl } from '../../shared/beeline-benefits'
import type { MarketOffer } from '../../shared/market'
import { MarketCardPreview, marketValidity, priceText, summaryFor } from './BenefitCard'
import './creative-placement-preview.css'

function tintFrame({ currentTarget: image }: SyntheticEvent<HTMLImageElement>) {
  const frame = image.closest<HTMLElement>('[data-creative-tint]')
  if (!frame) return
  const canvas = document.createElement('canvas')
  canvas.width = 12
  canvas.height = 8
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  try {
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    for (const [row, position] of [[0, 'top'], [7, 'bottom']] as const) {
      const pixels = ctx.getImageData(0, row, 12, 1).data
      const rgb = [0, 0, 0]
      let weight = 0
      for (let pixel = 0; pixel < pixels.length; pixel += 4) {
        const alpha = pixels[pixel + 3] / 255
        weight += alpha
        for (let channel = 0; channel < 3; channel++) rgb[channel] += pixels[pixel + channel] * alpha
      }
      if (weight) frame.style.setProperty('--creative-' + position, 'rgb(' + rgb.map(channel => Math.round(channel / weight)).join(' ') + ')')
    }
  } catch {
    // Для изображений с другого домена сохраняем заданный в CSS фон.
  }
}

export function CreativePlacementArt({image,className}: {image:string;className?:string}) {
  return <div key={image} className={className} data-creative-tint="">
    {image ? <img src={image} alt="" draggable={false} onLoad={tintFrame}/> : <Ticket size={36} aria-hidden="true"/>}
  </div>
}

export function MobilePromoCreative({offer,onPreview}: {offer:MarketOffer;onPreview?:()=>void}) {
  const {brand,benefit,condition} = summaryFor(offer)
  const validity = marketValidity(offer)
  const image = marketArtworkUrl(offer)
  return <div className="mobile-promo-creative" data-creative-tint="" key={image}>
    <header className="mobile-promo-creative__header">
      <p>{brand}</p>
      <small>{offer.source ? 'Реклама · Для абонентов билайна' : 'Реклама'}{offer.erid && ' · erid '+offer.erid}</small>
    </header>
    <div className="mobile-promo-creative__art">
      {image ? <img src={image} alt="" draggable={false} onLoad={tintFrame}/> : <Ticket size={36} aria-hidden="true"/>}
    </div>
    <div className="mobile-promo-creative__copy">
      <h2>{priceText(benefit)}</h2>
      {condition && <p>{priceText(condition)}</p>}
      {validity && <small>{validity}</small>}
      {onPreview
        ? <button className="mobile-promo-creative__action" type="button" aria-haspopup="dialog" onClick={onPreview}>Подробнее <ArrowUpRight size={16} aria-hidden="true"/></button>
        : <span className="mobile-promo-creative__action">Подробнее <ArrowUpRight size={16} aria-hidden="true"/></span>}
    </div>
  </div>
}

const placements = [
  {id:'mobile', label:'Мобильное промо'},
  {id:'ticket', label:'Билет'},
  {id:'catalog', label:'Каталог'},
] as const

export function CreativePlacementPreview({offer,advertiser,onPreview}: {offer:MarketOffer;advertiser:string;onPreview:()=>void}) {
  const [placement,setPlacement] = useState<(typeof placements)[number]['id']>('catalog')
  const {brand,benefit,condition} = summaryFor(offer)
  const validity = marketValidity(offer)
  return <>
    <div className="creative-preview-switch" role="group" aria-label="Формат предпросмотра">
      {placements.map(({id,label}) => <button key={id} type="button" className="bl-btn bl-btn--s"
        aria-pressed={placement===id} onClick={()=>setPlacement(id)}>{label}</button>)}
    </div>
    {placement==='catalog' ? <MarketCardPreview offer={offer} advertiser={advertiser} onPreview={onPreview}/> :
      placement==='mobile' ? <figure className="creative-preview-mobile">
        <MobilePromoCreative offer={offer} onPreview={onPreview}/>
        {advertiser && <figcaption>Рекламодатель · {advertiser}</figcaption>}
      </figure> : <figure className="creative-preview-ticket">
        <CreativePlacementArt className="creative-preview-ticket__art" image={marketArtworkUrl(offer)}/>
        <div className="creative-preview-ticket__copy">
          <p>{brand}</p>
          <h2>{priceText(benefit)}</h2>
          {condition && <p>{priceText(condition)}</p>}
          {validity && <p>{validity}</p>}
          <button className="bl-btn bl-btn--s" type="button" aria-haspopup="dialog" onClick={onPreview}>Условия предложения</button>
        </div>
        {advertiser && <figcaption>Рекламодатель · {advertiser}</figcaption>}
      </figure>}
  </>
}
