import { useEffect, useRef, useState } from 'react'
import LandingV4 from './LandingV4'
import cityMap from '../assets/audience/moscow.webp'
import districtMap from '../assets/audience/district.webp'
import shopMap from '../assets/audience/shop.webp'
import './landing-v5.css'

const chapters = [
  { name: 'Абоненты', at: 0, map: cityMap, caption: 'Каждая точка — абонент билайна со своим набором признаков.' },
  { name: 'Аудитория', at: .49, map: districtMap, caption: 'Жёлтым отмечены абоненты в районе магазина, у которых сегодня день рождения жены.' },
  { name: 'Триггер', at: .98, map: shopMap, caption: 'В день рождения жены абонент получает предложение от цветочного магазина рядом.' },
]
const staticScene = '(prefers-reduced-motion: reduce), (max-height: 560px)'

function ramp(value: number, start: number, end: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)))
  return t * t * (3 - 2 * t)
}

function AudienceScene() {
  const section = useRef<HTMLElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLDivElement>(null)
  const choose = useRef<(index: number) => void>(() => {})
  const [chapter, setChapter] = useState(0)

  useEffect(() => {
    const sectionElement = section.current, trackElement = track.current, scene = field.current
    if (!sectionElement || !trackElement || !scene) return
    const root = sectionElement, runway = trackElement
    const maps = Array.from(scene.querySelectorAll<HTMLElement>('.v5-map-layer'))
    const notes = Array.from(scene.querySelectorAll<HTMLElement>('.v5-map-note'))
    const messageElement = scene.querySelector<HTMLElement>('.v5-message')
    if (!messageElement) return
    const message = messageElement
    const preference = window.matchMedia(staticScene)
    let visible = false, frame = 0, previousTime = 0, shown = -1, active = -1, still = 0
    let inset = 0, distance = 0
    function paint(p: number) {
      const firstZoom = ramp(p, .035, .46), secondZoom = ramp(p, .50, .86)
      const district = ramp(p, .23, .42), shop = ramp(p, .65, .82)
      const trigger = ramp(p, .78, .87), offer = ramp(p, .86, .95)
      const scales = [1 + firstZoom * 1.9, 1 + .21 * firstZoom + secondZoom * 1.65, 1 + .16 * secondZoom]
      const alphas = [district === 1 ? 0 : 1, shop === 1 ? 0 : district, shop]
      maps.forEach((map, i) => {
        map.style.opacity = String(alphas[i])
        map.style.transform = `scale(${scales[i]})`
      })
      const noteAlphas = [1 - ramp(p, .13, .27), district * (1 - ramp(p, .55, .66)), trigger]
      notes.forEach((note, i) => { note.style.opacity = String(noteAlphas[i]) })
      message.style.opacity = String(offer)
      message.style.transform = `translateY(${(1 - offer) * 14}px)`
      message.setAttribute('aria-hidden', String(offer === 0))
      const next = p < .33 ? 0 : p < .765 ? 1 : 2
      if (next !== active) { active = next; setChapter(next) }
    }
    function render(time: number) {
      frame = 0
      if (!visible) return
      const target = preference.matches || !distance ? still :
        Math.max(0, Math.min(1, (inset - root.getBoundingClientRect().top) / distance))
      // Time-based damping follows wheel, touch and scrollbar without a frame-rate dependency.
      const dt = previousTime ? Math.min(time - previousTime, 80) : 16
      previousTime = time
      shown = preference.matches || shown < 0 || Math.abs(target - shown) < .0004
        ? target : shown + (target - shown) * (1 - Math.exp(-dt / 52))
      paint(shown)
      if (shown !== target) schedule()
      else previousTime = 0
    }
    function schedule() {
      if (visible && !frame) frame = requestAnimationFrame(render)
    }
    function measure() {
      inset = parseFloat(getComputedStyle(root).getPropertyValue('--network-top'))
      distance = runway.offsetHeight
      schedule()
    }
    function modeChanged() { still = chapters[Math.max(0, active)].at; measure() }
    choose.current = index => {
      const to = chapters[index].at
      if (preference.matches) { still = to; schedule(); return }
      window.scrollTo({ top: window.scrollY + root.getBoundingClientRect().top - inset + distance * to, behavior: 'smooth' })
    }
    if (window.location.hash === '#audience') root.scrollIntoView({ behavior: 'instant' })
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (!visible) { shown = -1; previousTime = 0 }
      schedule()
    }, { rootMargin: '250px 0px' })
    visibility.observe(root)
    const resize = new ResizeObserver(measure)
    resize.observe(runway)
    resize.observe(scene)
    measure()
    window.addEventListener('scroll', schedule, { passive: true })
    preference.addEventListener('change', modeChanged)
    return () => {
      cancelAnimationFrame(frame)
      visibility.disconnect(); resize.disconnect()
      window.removeEventListener('scroll', schedule)
      preference.removeEventListener('change', modeChanged)
      choose.current = () => {}
    }
  }, [])

  return <section id="audience" className="v5-audience" ref={section} aria-labelledby="v5-title">
    <div className="v5-track" ref={track} aria-hidden="true"/>
    <div className="v5-frame">
      <header className="v5-heading">
        <h2 id="v5-title">ваши клиенты <br/>уже здесь</h2>
        <dl className="v5-facts">
          <div><dt>абонентов билайна</dt><dd>30<span>+</span> <small>млн</small></dd></div>
          <div><dt>триггеров показа</dt><dd>200</dd></div>
        </dl>
      </header>
      <figure className="v5-figure">
        <div className="v5-field" ref={field}>
          {chapters.map(({ map, name }) => <div key={name} className="v5-map-layer" aria-hidden="true">
            <img src={map} alt="" decoding="async" loading="lazy" />
          </div>)}
          <div className="v5-map-note v5-city-note" aria-hidden="true">
            <span className="v5-map-location">Москва</span>
            <span className="v5-map-pin"><span>Замоскворечье</span></span>
          </div>
          <div className="v5-map-note v5-district-note" aria-hidden="true">
            <span className="v5-map-location">Замоскворечье</span>
            <span className="v5-map-pin"><span>Цветы «Ирис»</span></span>
            <span className="v5-map-key">Сегодня день рождения жены</span>
          </div>
          <div className="v5-map-note v5-shop-note" aria-hidden="true">
            <span className="v5-map-location">Цветы «Ирис»</span>
            <span className="v5-map-pin"><span><small>Сработал триггер</small>Сегодня день<br/>рождения жены</span></span>
          </div>
          <article className="v5-message" aria-hidden="true">
            <header><span className="v5-flower" aria-hidden="true">✿</span><div>Ирис<small>Цветочный магазин</small></div><small>сейчас</small></header>
            <h3>Букет со скидкой 15%</h3>
            <p>Загляните за цветами сегодня и назовите промокод.</p>
            <div className="v5-promo">Промокод <strong>BUKET15</strong></div>
          </article>
        </div>
        <figcaption className="v5-footer">
          <p>{chapters[chapter].caption}</p>
          <div role="group" aria-label="Этапы подбора аудитории" className="v5-chapters">
            {chapters.map((item, index) => <button type="button" key={item.name} aria-pressed={chapter === index}
              onClick={() => { choose.current(index); }}>{item.name}</button>)}
          </div>
        </figcaption>
      </figure>
    </div>
  </section>
}

export default function LandingV5() {
  return <LandingV4 audience={<AudienceScene/>}/>
}
