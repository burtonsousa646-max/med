import { Button } from '@carnica/ui-kit'
import { Link } from 'react-router'
import coffeeStory from '../assets/coffee-story.webp'
import phoneInHand from '../assets/surf-phone-in-hand-angled.webp'
import storefrontCoupon from '../assets/surf-storefront-coupon.webp'
import './carnica-how-it-works.css'

const steps = [
  { scene: 'owner', text: 'Собираете оффер и&nbsp;аудиторию', alt: 'Молодой бариста в терракотовом фартуке работает за ноутбуком у стойки.' },
  { scene: 'offer', text: 'Клиент видит оффер и&nbsp;промокод в&nbsp;приложении', alt: '' },
  { scene: 'guest', text: 'Встречаете нового лояльного клиента', alt: 'Тот же бариста передаёт гостье в красном свитере жёлтый стакан кофе.' },
]

export default function CarnicaHowItWorks() {
  return (
    <section className="cv6-story" id="audience-how" aria-labelledby="cv6-audience-how-title">
      <h2 id="cv6-audience-how-title">Как это работает</h2>
      <ol className="cv6-story__steps" role="list">
        {steps.map(({ scene, text, alt }, index) => (
          <li key={scene}>
            <div className="cv6-story__frame" data-scene={scene}>
              {scene === 'offer' ? (
                <div className="cv6-story__phone-shot">
                  <img className="cv6-story__hand" src={phoneInHand} width="1374" height="1145" alt="Клиентка в красном свитере держит телефон у стойки кофейни." loading="lazy" decoding="async" />
                  <div className="cv6-story__screen">
                    <div className="cv6-story__coupon">
                      <img src={storefrontCoupon} width="390" height="844" alt="" loading="lazy" decoding="async" />
                      <div className="cv6-story__offer">
                        <span>Surf Coffee</span>
                        <strong>5 чашек кофе</strong>
                        <b>за 300&nbsp;₽</b>
                      </div>
                      <div className="cv6-story__promo">
                        <span>Промокод</span>
                        <strong>SURF-5-BEE</strong>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <img className="cv6-story__panorama" src={coffeeStory} width="1774" height="887" alt={alt} loading="lazy" decoding="async" />
              )}
            </div>
            <p className="cv6-story__caption">
              <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
              {text}
            </p>
          </li>
        ))}
      </ol>
      <Button className="cv6-story__action cv6-launch-button" tagName={Link} to="/app/?start=campaign" data-campaign-start="how" view="primary" size="l">
        Запустить рекламу
      </Button>
    </section>
  )
}
