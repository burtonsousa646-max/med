import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { Button } from '@carnica/ui-kit'
import { placementPromo } from '../../shared/partner-campaign-draft'
import SpecialProjectForm from './SpecialProjectForm'
import tag from '../assets/pricing-glass-tag.webp'
import displays from '../assets/pricing-glass-displays.webp'
import './carnica-pricing.css'

export default function CarnicaPricing({ active }: { active: boolean }) {
  const section = useRef<HTMLElement>(null)

  useEffect(() => {
    const node = section.current
    if (!node) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        node.dataset.entered = 'true'
        observer.disconnect()
      }
    }, { threshold: .12 })
    observer.observe(node)
    return () => { observer.disconnect(); }
  }, [])

  return <section ref={section} className="cv6-pricing" id="pricing" aria-labelledby="cv6-pricing-title">
    <h2 id="cv6-pricing-title">Стоимость размещения</h2>
    <div className="cv6-pricing__cards">
      <article className="cv6-rate cv6-rate--promo" aria-labelledby="cv6-rate-promo">
        <img className="cv6-rate__art" src={tag} width="1086" height="724" alt="" loading="lazy" decoding="async" />
        <header className="cv6-rate__header">
          <h3 id="cv6-rate-promo">Акционное размещение</h3>
          <p className="cv6-rate__price">{placementPromo.price}</p>
        </header>
        <div className="cv6-rate__glass">
          <div className="cv6-rate__terms">
            <p className="cv6-rate__label">{active ? 'До ' : 'Акция завершена'}{active && <time dateTime={placementPromo.endDate}>{placementPromo.endLabel}</time>}</p>
            <p>Размещение акции в приложении билайна и на площадках партнёров.</p>
          </div>
          {active && <Button tagName={Link} to="/app/?start=campaign" className="cv6-launch-button" data-campaign-start="promo" size="l" view="primary">Запустить рекламу</Button>}
        </div>
      </article>
      <article className="cv6-rate cv6-rate--special" aria-labelledby="cv6-rate-special">
        <img className="cv6-rate__art" src={displays} width="1086" height="724" alt="" loading="lazy" decoding="async" />
        <header className="cv6-rate__header">
          <h3 id="cv6-rate-special">Спецпроект</h3>
          <p className="cv6-rate__price">По запросу</p>
        </header>
        <div className="cv6-rate__glass">
          <div className="cv6-rate__terms">
            <p className="cv6-rate__label">Для крупных клиентов</p>
            <p>Подберём формат под задачу вашего бренда и рассчитаем стоимость индивидуально.</p>
          </div>
          <SpecialProjectForm />
        </div>
      </article>
    </div>
  </section>
}
