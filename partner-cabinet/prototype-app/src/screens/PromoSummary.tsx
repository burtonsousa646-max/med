import { useRef } from 'react'
import { MarketCardPreview, summaryFor } from './BenefitCard'
import { OfferTermsDialog } from './OfferTermsDialog'
import { OfferSurfaces } from './OfferSurfaces'
import { promoMarketCard } from '../../shared/campaign-market'
import { usePlacementPromo } from './usePlacementPromo'
import { areaOf, audienceText, geo, offerDetails, submittedTargeting, type Promo } from '../../shared/mvp-promo'
import { placementPromo } from '../../shared/partner-campaign-draft'

type PreviewProps={offer:Promo;company:string;category?:string}

export function PromoPreview({offer,company,category,examples=false,showAdvertiser=false}:PreviewProps & {
  examples?:boolean;showAdvertiser?:boolean
}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const marketCard=promoMarketCard(offer,company || 'Название компании из реквизитов',category)
  const preview=<MarketCardPreview offer={marketCard} advertiser={showAdvertiser?company:undefined} onPreview={()=>dialog.current?.showModal()}/>
  return <>
    {preview}
    {examples && <details className="mvp-other-surfaces">
      <summary>Примеры других размещений</summary>
      <OfferSurfaces compact inlinePlaces>{preview}</OfferSurfaces>
    </details>}
    <OfferTermsDialog dialog={dialog} brand={summaryFor(marketCard).brand} offer={marketCard.offer} terms={offerDetails(offer)}/>
  </>
}

function PlacementPrice() {
  const active=usePlacementPromo()
  return <div className="mvp-summary-price">
    <dt>Размещение</dt>
    <dd>{active ? <><strong>{placementPromo.price}</strong> до {placementPromo.endLabel}</> : 'Уточните стоимость у менеджера'}</dd>
  </div>
}

function Details({text}:{text:string}) {
  if(text.length<=200 && text.split('\n').length<5)return <>{text}</>
  return <details><summary>Посмотреть полностью</summary>{text}</details>
}

export function PromoSummary({offer,company,category,inn,repeat=false}:PreviewProps & {inn?:string;repeat?:boolean}) {
  const target=submittedTargeting(offer)
  return <section className="mvp-summary ym-hide-content" aria-label="Перед отправкой">
    <h3 className="bl-h4">Перед отправкой</h3>
    <div className="mvp-summary-body">
      <div className="mvp-live-preview">
        <PromoPreview offer={offer} company={company} category={category} examples={repeat}/>
      </div>
      <dl>
        {!repeat && <div><dt>Организация</dt><dd>{company || 'Укажите название компании'}{inn && <span>ИНН {inn}</span>}</dd></div>}
        <div><dt>Бренд на витрине</dt><dd>{offer.brandName?.trim() || company || 'Название компании из реквизитов'}</dd></div>
        <div><dt>Предложение</dt><dd>{offer.cond.trim() || 'Укажите заголовок'}</dd></div>
        <div><dt>Скидка</dt><dd>{offer.off ? offer.off+'%' : 'Укажите скидку'}</dd></div>
        <div><dt>Промокод</dt><dd>{offer.code || 'Укажите промокод'}</dd></div>
        {offer.terms?.trim() && <div><dt>Условия акции</dt><dd><Details text={offer.terms.trim()}/></dd></div>}
        <div><dt>Действует до</dt><dd>{offer.till ? offer.till.split('-').reverse().join('.') : 'Укажите дату'}</dd></div>
        {offer.online
          ? <div><dt>Только онлайн</dt><dd><Details text={offer.site.trim() || offer.redeemAt || 'Укажите ссылку или место ввода кода'}/></dd></div>
          : <div><dt>Точки продаж</dt><dd>{target.addresses?.join('\n') || 'Укажите адрес'}</dd></div>}
        <div><dt>Аудитория</dt><dd>{audienceText(offer)}{areaOf(offer)===geo.choices[0] && <span>Точный радиус показа не задан.</span>}</dd></div>
        {target.wishes && <div><dt>Пожелания к показу</dt><dd>{target.wishes}</dd></div>}
        <PlacementPrice/>
      </dl>
    </div>
  </section>
}
