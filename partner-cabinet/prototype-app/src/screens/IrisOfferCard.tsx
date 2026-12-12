import { Info, Ticket } from 'lucide-react'
import { priceText } from '../../shared/market-catalog'
import type { MarketOffer } from '../../shared/market'
import { summaryFor } from './BenefitCard'
import './iris-offer-card.css'

export default function IrisOfferCard({ offer }: { offer: MarketOffer }) {
  const { brand, benefit, condition } = summaryFor(offer)
  const age = condition.match(/(?:^|[^0-9])(0|6|12|16|18)\+(?=\s|[,.!?;)]|$)/u)?.[1]
  const shortCondition = condition.replace(/(?:^|,\s*|\s*·\s*|\s*\(\s*|\s+)(?:0|6|12|16|18)\+\)?[.!]?\s*$/u, '').trim()
  const fillsArtwork = offer.source && /^\/img\/beeline-benefits\/[\w.-]+\.(?:png|jpg)$/.test(offer.image)
  return (
    <article className="iris-offer-card">
      {offer.image ? (
        <div
          className="iris-offer-card__art"
          data-layout={offer.offer.layout}
          data-source={!!fillsArtwork || undefined}
          style={fillsArtwork ? { borderImageSource: 'url("' + offer.image + '")' } : undefined}
        >
          <img src={offer.image} alt="" loading="lazy" />
        </div>
      ) : <div className="iris-offer-card__placeholder"><Ticket size={32} /></div>}
      <div className="iris-offer-card__copy">
        <div className="iris-offer-card__main">
          <h3 className="iris-offer-card__benefit">{priceText(benefit)}</h3>
          {shortCondition && <p>{priceText(shortCondition)}</p>}
        </div>
        <div className="iris-offer-card__foot">
          <span className="iris-offer-card__brand">
            {offer.logo && <img src={offer.logo} alt="" width="16" height="16" />}
            <span>{brand}</span>
          </span>
          {age && <span className="iris-offer-card__age">{age}+</span>}
          <span className="iris-offer-card__disclosure">Реклама <Info size={12} aria-hidden="true" /></span>
        </div>
      </div>
    </article>
  )
}
