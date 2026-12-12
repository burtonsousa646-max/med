import '@fontsource-variable/golos-text'
import { ArrowUpRight, Search, ShoppingBag } from 'lucide-react'
import lipsticks from '../assets/iris-beauty-lipsticks.webp'
import IrisOfferCard from './IrisOfferCard'
import { irisLogo, irisOffer } from './iris-demo-offer'
import './iris-beauty-placement.css'

export default function IrisBeautyPlacement({ detail }: { detail: boolean }) {
  return (
    <div className="iris-beauty" data-detail={detail}>
      <div className="iris-beauty__screen">
        <div className="iris-beauty__bar">
          <span>Каталог</span>
          <div className="iris-beauty__icons" aria-hidden="true">
            <Search />
            <ShoppingBag />
          </div>
        </div>
        <div className="iris-beauty__title">
          <img src={lipsticks} alt="" decoding="async" />
          <span>Подарки</span>
        </div>
        <div className="iris-beauty__photo">
          <img className="iris-beauty__bouquet" src={irisOffer.image} alt="" decoding="async" />
          <img className="iris-beauty__mark" src={irisLogo} alt="" />
        </div>
        <div className="iris-beauty__offer">
          <IrisOfferCard offer={irisOffer} />
        </div>
        <div className="iris-beauty__actions">
          <div className="iris-beauty__open" aria-hidden={detail}>
            Условия акции <ArrowUpRight aria-hidden="true" />
          </div>
          <div className="iris-beauty__coupon" aria-hidden={!detail}>
            <span>Промокод</span>
            <strong>{irisOffer.offer.promo}</strong>
          </div>
        </div>
      </div>
    </div>
  )
}
