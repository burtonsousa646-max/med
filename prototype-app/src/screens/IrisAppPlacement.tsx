import { Bookmark, ChevronLeft, Copy, Info, Ticket } from 'lucide-react'
import beegptLogo from '../../../design-system/assets/beegpt-logo.svg'
import { beelineOffers } from '../../shared/beeline-benefits'
import IrisOfferCard from './IrisOfferCard'
import { irisLogo, irisOffer } from './iris-demo-offer'
import './iris-app-placement.css'

const giftOffer = beelineOffers.find(offer => offer.id.endsWith('000000003552'))

export default function IrisAppPlacement({ detail }: { detail: boolean }) {
  return <div className="iris-app" data-detail={detail}>
    <div className="iris-app__toolbar">
      <span><ChevronLeft /></span>
      {detail ? <span><Bookmark /><Info /></span> : <span>мои купоны <Ticket /></span>}
    </div>
    {detail ? <div className="iris-app__ticket">
      <img className="iris-app__ticket-art" src={irisOffer.image} alt="" decoding="async" />
      <div className="iris-app__merchant"><img src={irisLogo} alt="" />Ирис</div>
      <strong>{irisOffer.catalog?.benefit}</strong>
      <small>{irisOffer.catalog?.condition}</small>
      <div className="iris-app__tear" />
      <div className="iris-app__code"><small>Промокод</small><b>{irisOffer.offer.promo}</b><Copy /></div>
      <span className="iris-app__action">Применить купон</span>
    </div> : <>
      <div className="iris-app__hero">
        <img className="iris-app__photo" src={irisOffer.image} alt="" decoding="async" loading="lazy" />
        <div className="iris-app__hero-title">
          <div className="iris-app__merchant"><img src={irisLogo} alt="" />Ирис</div>
          <strong>{irisOffer.catalog?.benefit}</strong>
          <small>{irisOffer.catalog?.condition}</small>
        </div>
        <div className="iris-app__dots"><i /><i /><i /></div>
      </div>
      <div className="iris-app__catalog">
        <div className="iris-app__heading">Подарки и акции</div>
        <IrisOfferCard offer={irisOffer} />
        {giftOffer && <IrisOfferCard offer={giftOffer} />}
      </div>
      <div className="iris-app__dock"><span><Bookmark /></span><img src={beegptLogo} alt="" /></div>
    </>}
  </div>
}
