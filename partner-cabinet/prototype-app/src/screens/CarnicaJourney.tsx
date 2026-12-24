import { Accordion, Button } from '@carnica/ui-kit'
import { Link } from 'react-router'
import { analytics } from '../analytics'
import { platformName } from '../../shared/brand'
import { placementPromo } from '../../shared/partner-campaign-draft'
import barberWide from '../assets/cta-barber-tiles-2172.webp'
import barberWideSmall from '../assets/cta-barber-tiles-1296.webp'
import barberPortrait from '../assets/cta-barber-tiles-1024.webp'
import barberPortraitSmall from '../assets/cta-barber-tiles-576.webp'
import './carnica-journey.css'

const questions = [
  {
    id: 'format',
    question: 'Что подготовить для первой акции?',
    answer: <>
      <ul className="carnica-journey__checklist">
        <li>Для входа — рабочая почта.</li>
        <li>Для акции — предложение, промокод, срок действия и инструкция, как применить код.</li>
        <li>Для договора — ИНН, реквизиты компании и банка, ФИО и должность подписанта. Для ИП должность необязательна.</li>
      </ul>
      <p>Реквизиты можно заполнить вручную или загрузить из карточки компании. Если понадобится время, продолжите из сохранённого черновика.</p>
      <p>После отправки первой кампании подпишите договор и загрузите его в кабинет. Менеджер проверит подпись, и кампания перейдёт на модерацию.</p>
    </>,
  },
  {
    id: 'website',
    question: 'Как провести акцию, если у меня нет сайта?',
    answer: 'Укажите адрес и напишите в условиях, как воспользоваться промокодом на месте. Например, гость находит вашу кофейню на витрине, показывает код бариста и получает кофе в подарок к завтраку.',
  },
  {
    id: 'audience',
    question: 'Можно ли показать акцию людям рядом с магазином?',
    answer: 'Да. Укажите адрес магазина. Вы можете пригласить тех, кто живёт, часто бывает или сейчас находится поблизости. Минимальный радиус показа — 500 метров.',
  },
  {
    id: 'publication',
    question: 'Когда и где клиенты увидят мою акцию?',
    answer: 'Когда договор подписан и подтверждён, команда проверяет акцию. Статус виден в кабинете. После публикации клиенты увидят карточку на площадках вашей кампании — в приложении билайна, на веб-витрине или у партнёров.',
  },
  {
    id: 'results',
    question: 'Как узнать, заинтересовала ли акция клиентов?',
    answer: 'Откройте «Статистику» в кабинете и выберите период. Для каждой кампании вы увидите число показов на витрине, открытий карточки и просмотров промокода.',
  },
] as const

export default function CarnicaJourney({ promoActive }: { promoActive: boolean }) {
  const priceTerms = promoActive
    ? `Мы разместим вашу акцию в приложении билайна и на площадках партнёров. Цена действует по ${placementPromo.lastDayLabel} включительно.`
    : `Акция завершилась. По ${placementPromo.lastDayLabel} включительно в эту цену входило размещение в приложении билайна и на площадках партнёров.`
  const priceQuestion = {
    id: 'price' as const,
    question: `Что входит в размещение за ${placementPromo.price.replaceAll(' ', '\u00a0')}?`,
    answer: `${priceTerms} Если вы представляете крупный бренд и вам нужен особый формат кампании, обсудите спецпроект — его стоимость рассчитаем индивидуально.`,
  }

  return (
    <div className="carnica-journey">
      <section id="faq" className="carnica-journey__section carnica-journey__faq" aria-labelledby="carnica-faq-title">
        <h2 id="carnica-faq-title">Частые вопросы</h2>
        <div>
          {[priceQuestion, ...questions].map(({ id, question, answer }) => (
            <Accordion
              key={id}
              onToggle={event => {
                if (event.currentTarget.open) analytics.event('mvp_faq_open', { question: id })
              }}
              id={`carnica-faq-${id}`}
              label={question}
              labelTagName="span"
              summaryProps={{ 'aria-label': question }}
              summaryClassName="carnica-journey__question-title"
              className="carnica-journey__question"
            >
              {typeof answer === 'string' ? <p>{answer}</p> : answer}
            </Accordion>
          ))}
        </div>
      </section>
      <section id="start" className="carnica-journey__callout" aria-labelledby="carnica-start-title">
        <picture className="carnica-journey__scene">
          <source media="(max-width: 600px)" srcSet={`${barberPortraitSmall} 576w, ${barberPortrait} 1024w`} sizes="100vw" />
          <img className="carnica-journey__barber" src={barberWide}
            srcSet={`${barberWideSmall} 1296w, ${barberWide} 2172w`}
            sizes="(max-width: 1680px) 94vw, 1584px"
            width="2172" height="724" loading="lazy" decoding="async"
            alt="Барбер встречает посетителя у свободного жёлтого кресла." />
        </picture>
        <div className="carnica-journey__invitation">
          <h2 id="carnica-start-title">Пригласите тех, кто рядом</h2>
          <p>Стрижка со скидкой, кофе в подарок или букет к празднику — с какой акции начнёте вы?</p>
          <Button tagName={Link} to="/app/?start=campaign" view="primary" size="l" className="cv6-launch-button" data-campaign-start="final">Запустить рекламу</Button>
          <small>Доступно для&nbsp;ИП и&nbsp;юрлиц</small>
        </div>
      </section>

    </div>
  )
}

export function CarnicaJourneyFooter() {
  return (
    <footer className="carnica-journey__footer">
      <span>© 2026 {platformName}</span>
      <nav aria-label="Правовые документы">
        <a href={`${import.meta.env.BASE_URL}docs/invitation-v4.pdf`} target="_blank" rel="noopener noreferrer">Оферта</a>
        <Link to="/v4/privacy">Обработка данных</Link>
      </nav>
    </footer>
  )
}
