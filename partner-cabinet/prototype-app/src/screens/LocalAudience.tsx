import { ArrowRight } from 'lucide-react'
import audienceWalk from '../assets/audience/beeline-walk.jpg'
import './local-audience.css'

const interestExamples = [
  { offer: 'Мебель', target: 'Переехал в новостройку' },
  { offer: 'Детская карта', target: 'Сим для ребенка' },
  { offer: 'Кофейня', target: 'Проходит рядом' },
  { offer: 'Салон красоты', target: 'Женщины, живут рядом' },
]

export default function LocalAudience() {
  return (
    <section className="cv6-audience" id="audience" aria-labelledby="cv6-audience-title">
      <h2 id="cv6-audience-title">Расскажите о&nbsp;своём бизнесе абонентам билайн и&nbsp;партнеров</h2>
      <div className="cv6-audience-grid">
        <article className="cv6-geo">
          <img
            className="cv6-geo__photo"
            src={audienceWalk}
            width="1254"
            height="1254"
            loading="lazy"
            decoding="async"
            alt="Девушка в жёлто-чёрной вязаной шапочке билайн смотрит в телефон на ходу."
          />
          <div className="cv6-audience-copy">
            <h3>Реклама в&nbsp;радиусе от&nbsp;500&nbsp;метров</h3>
            <p>
              Укажите адрес своего бизнеса, а&nbsp;мы покажем рекламу{' '}
              <span>всем, кто находится, живет и часто бывает поблизости.</span>
            </p>
          </div>
        </article>
        <article className="cv6-offers">
          <div className="cv6-audience-copy">
            <h3>Реклама по&nbsp;интересам</h3>
            <p>
              Выберите близкие к&nbsp;вашим услугам таргеты{' '}
              <span>и&nbsp;покажите рекламу тем, кто действительно ваш.</span>
            </p>
          </div>
          <table className="cv6-offers__table" aria-label="Примеры рекламы по интересам">
            <thead>
              <tr>
                <th scope="col">Вы продаете</th>
                <th scope="col">Таргет</th>
              </tr>
            </thead>
            <tbody>
              {interestExamples.map(({ offer, target }) => (
                <tr key={offer}>
                  <td>{offer}</td>
                  <td>
                    <span>
                      <ArrowRight size={17} aria-hidden="true" />
                      {target}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      </div>
    </section>
  )
}
