import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '@carnica/ui-kit'
import { analytics } from '../analytics'
import daylight from '../assets/iris-daylight.mp4'
import IrisPlacementScene from './IrisPlacementScene'
import './carnica-showcase.css'

const channels = [
  { label: 'Приложение', title: 'В приложении билайна', copy: 'Клиент открывает «Подарки и акции» и получает промокод «Ириса» к заказу букета.' },
  { label: 'На сайте', title: 'На веб-витрине', copy: 'В подборке подарков клиент видит букет, логотип мастерской и условия акции.' },
  { label: 'У партнеров', title: 'В каталоге бьюти-партнёра', copy: 'Клиент выбирает подарок и находит предложение «Ириса» среди товаров для красоты.' },
]
const stepDuration = (step: number) => step % 2 === 0 ? 4100 : 2400

export default function CarnicaShowcase() {
  const section = useRef<HTMLElement>(null)
  const ambient = useRef<HTMLVideoElement>(null)
  const [step, setStep] = useState(0)
  const [paused, setPaused] = useState(false)
  const [inView, setInView] = useState(false)
  const [visible, setVisible] = useState(() => !document.hidden)
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const remaining = useRef({ step: 0, ms: stepDuration(0) })
  const channel = Math.floor(step / 2)
  const running = inView && visible && !reduced && !paused

  useEffect(() => {
    if (!section.current) return
    const observer = new IntersectionObserver(([entry]) => { setInView(entry.isIntersecting); })
    observer.observe(section.current)
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    const syncMotion = () => { setReduced(preference.matches); }
    const syncVisibility = () => { setVisible(!document.hidden); }
    preference.addEventListener('change', syncMotion)
    document.addEventListener('visibilitychange', syncVisibility)
    return () => {
      observer.disconnect()
      preference.removeEventListener('change', syncMotion)
      document.removeEventListener('visibilitychange', syncVisibility)
    }
  }, [])

  useEffect(() => {
    if (remaining.current.step !== step) remaining.current = { step, ms: stepDuration(step) }
    if (!running) return
    const end = performance.now() + remaining.current.ms
    const timer = window.setTimeout(() => { setStep(s => (s + 1) % (channels.length * 2)); }, remaining.current.ms)
    return () => {
      clearTimeout(timer)
      remaining.current = { step, ms: Math.max(0, end - performance.now()) }
    }
  }, [running, step])

  useEffect(() => {
    const video = ambient.current
    if (!video || !running) return
    void video.play().catch(() => { /* При блокировке автовоспроизведения экраны продолжают свой показ. */ })
    return () => { video.pause(); }
  }, [running])

  function select(index: number) {
    if (index !== channel) analytics.event('mvp_placement_select', { placement: (['app', 'web', 'partners'] as const)[index] })
    setStep(index * 2)
  }

  function onChapterKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = channels.length - 1
    const target = { ArrowRight: (index + 1) % channels.length, ArrowLeft: (index + last) % channels.length, Home: 0, End: last }[event.key]
    if (target === undefined) return
    event.preventDefault()
    select(target)
    event.currentTarget.parentElement?.querySelectorAll('button')[target]?.focus({ preventScroll: true })
  }

  return <section className="carnica-showcase" id="showcase" aria-labelledby="carnica-showcase-heading"
    style={{ '--selected': channel } as CSSProperties}>
    <header className="carnica-showcase__intro">
      <h2 id="carnica-showcase-heading">Ваша акция на витринах билайна и партнёров</h2>
      <p>Покажите свой бренд и дайте повод для покупки. Например, мастерская «Ирис» дарит вазу к букету пионов.</p>
    </header>
    <div className="carnica-showcase__controls" role="group" aria-label="Площадка размещения">
        {channels.map(({label}, index) => <button key={label} type="button" aria-controls="carnica-placement-film"
          aria-pressed={channel === index} onClick={() => { select(index); }} onKeyDown={event => { onChapterKey(event, index); }}>{label}</button>)}
    </div>
    <figure className="carnica-showcase__film" id="carnica-placement-film" ref={section}
      aria-label={channels[channel].title + '. Девушка-флорист рядом с акцией «Ириса». Ваза в подарок к букету пионов. Пример промокода PION.'}>
      {!reduced && <video ref={ambient} src={daylight} muted playsInline loop preload="none" aria-hidden="true" />}
      <IrisPlacementScene channel={channel} detail={!reduced && step % 2 === 1} />
      {!reduced && <button className="carnica-showcase__film-toggle" type="button"
        onClick={() => {
          analytics.event('mvp_video_toggle', { action: paused ? 'play' : 'pause' })
          setPaused(value => !value)
        }}>
        <span>{paused ? 'Воспроизвести видео' : 'Приостановить видео'}</span>
      </button>}
    </figure>
    <div className="carnica-showcase__footer">
      <div className="carnica-showcase__caption" key={channel}><h3>{channels[channel].title}</h3><p>{channels[channel].copy}</p></div>
      <Button tagName={Link} to="/app/?start=campaign" className="cv6-launch-button" data-campaign-start="where" view="primary" size="l">Запустить рекламу</Button>
    </div>
  </section>
}
