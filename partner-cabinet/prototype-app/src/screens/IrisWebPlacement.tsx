import { ArrowLeft, Bookmark, Coffee, CreditCard, HeartPulse, LayoutGrid, MonitorSmartphone, Search, ShoppingBag, ShoppingBasket, Ticket } from 'lucide-react'
import beelineLogo from '../../../design-system/assets/beeline-logo.svg'
import beegptLogo from '../../../design-system/assets/beegpt-logo.svg'
import { beelineOffers } from '../../shared/beeline-benefits'
import IrisOfferCard from './IrisOfferCard'
import { irisLogo, irisOffer } from './iris-demo-offer'
import './iris-web-placement.css'

const shoppingOfferIds = new Set(['000000001512', '000000003552', '000000004263'])
const shoppingOffers = [irisOffer, ...beelineOffers.filter(({ id }) => shoppingOfferIds.has(id.split('-').at(-1) ?? ''))]
const categories = [
  { label: 'Всё', Icon: LayoutGrid },
  { label: 'Покупки и подарки', Icon: ShoppingBag },
  { label: 'Магазины у дома', Icon: ShoppingBasket },
  { label: 'Еда и кофе', Icon: Coffee },
  { label: 'Здоровье', Icon: HeartPulse },
  { label: 'Развлечения', Icon: Ticket },
  { label: 'Финансы и страхование', Icon: CreditCard },
  { label: 'Цифровые сервисы', Icon: MonitorSmartphone },
]

export default function IrisWebPlacement({ detail }: { detail: boolean }) {
  return (
    <div className="iris-web-placement">
      <div className="iris-web-placement__page" data-detail={detail}>
        <header className="iris-web-placement__header">
          <div className="iris-web-placement__brand">
            <img src={beelineLogo} alt="билайн" />
            <span>партнерская<br />платформа</span>
          </div>
          <div className="iris-web-placement__links">
            <span>Стать партнёром</span>
            <span>Личный кабинет</span>
          </div>
        </header>

        {detail ? (
          <>
            <div className="iris-web-placement__toolbar">
              <span><ArrowLeft aria-hidden="true" />В каталог</span>
              <span><Bookmark aria-hidden="true" /></span>
            </div>
            <div className="iris-web-placement__offer">
              <img className="iris-web-placement__photo" src={irisOffer.image} alt="Букет розовых пионов в вазе" decoding="async" />
              <div className="iris-web-placement__copy">
                <div className="iris-web-placement__merchant"><img src={irisLogo} alt="" />{irisOffer.catalog?.brand}</div>
                <p className="iris-web-placement__title">{irisOffer.catalog?.benefit}</p>
                <p className="iris-web-placement__condition">{irisOffer.catalog?.condition}</p>
                <strong className="iris-web-placement__coupon">{irisOffer.offer.promo}</strong>
                <span className="iris-web-placement__coupon-action">Скопировать промокод</span>
                <span className="iris-web-placement__legal">Реклама · {irisOffer.name}</span>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="iris-web-placement__heading">
              <p>предложения</p>
              <span>мои интересы</span>
            </div>
            <div className="iris-web-placement__search">
              <Search aria-hidden="true" />
              <span>Бренд, товар или услуга</span>
              <img src={beegptLogo} alt="beeGPT" />
            </div>
            <div className="iris-web-placement__navigation">
              {categories.map(({ label, Icon }, index) => (
                <span key={label} data-current={index === 0 || undefined}><Icon aria-hidden="true" />{label}</span>
              ))}
            </div>
            <section className="iris-web-placement__section">
              <header><h2>покупки и подарки</h2><span>{shoppingOffers.length} предложения</span></header>
              <div className="iris-web-placement__catalog">
                {shoppingOffers.map(offer => <IrisOfferCard key={offer.id} offer={offer} />)}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  )
}
