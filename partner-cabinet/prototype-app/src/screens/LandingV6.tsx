import { useEffect, useRef, useState } from 'react'
import { Menu, X } from 'lucide-react'
import { Link } from 'react-router'
import { Button, Text, ThemeProvider } from '@carnica/ui-kit'
import { placementPromo } from '../../shared/partner-campaign-draft'
import { Brand } from '../ui'
import { analytics } from '../analytics'
import CarnicaHeroPoster from './CarnicaHeroPoster'
import CarnicaShowcase from './CarnicaShowcase'
import CarnicaPricing from './CarnicaPricing'
import CarnicaJourney, { CarnicaJourneyFooter } from './CarnicaJourney'
import LocalAudience from './LocalAudience'
import CarnicaHowItWorks from './CarnicaHowItWorks'
import '../carnica.css'
import './landing-v6.css'

const promotionEndsAt = Date.parse(placementPromo.endDate + 'T00:00:00+03:00')

const sections = [
  ['.cv6-hero', 'hero'], ['#audience', 'audience'], ['#audience-how', 'how'],
  ['#showcase', 'showcase'], ['#pricing', 'pricing'], ['#faq', 'faq'], ['#start', 'start'],
  ['.carnica-journey__footer', 'footer'],
] as const

export default function LandingV6() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [promoActive, setPromoActive] = useState(() => Date.now() < promotionEndsAt)
  const root = useRef<HTMLDivElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const sync = () => {
      clearTimeout(timer)
      const remaining = promotionEndsAt - Date.now()
      setPromoActive(remaining > 0)
      if (remaining > 0) timer = setTimeout(sync, Math.min(remaining, 2_147_483_647))
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])

  useEffect(() => {
    const unseen = new Map<Element, typeof sections[number][1]>()
    for (const [selector, section] of sections) {
      const node = root.current?.querySelector(selector)
      if (node) unseen.set(node, section)
    }
    const observer = new IntersectionObserver(entries => {
      for (const { target, intersectionRatio } of entries) {
        const section = unseen.get(target)
        if (!section || document.hidden || intersectionRatio < 0.1) continue
        unseen.delete(target)
        observer.unobserve(target)
        analytics.event('mvp_section_view', { section })
      }
    }, { threshold: 0.1 })
    const sync = () => {
      observer.disconnect()
      if (!document.hidden) for (const node of unseen.keys()) observer.observe(node)
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      unseen.clear()
      observer.disconnect()
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])

  useEffect(() => {
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView()
  }, [])

  return (
    <ThemeProvider initialTheme="light" className="carnica-theme">
      <div
        ref={root}
        className="cv6"
        onClickCapture={(event) => {
          const link = event.target instanceof Element && event.target.closest('a')
          if (!link) return
          if (link.hasAttribute('data-campaign-start')) {
            const source = link.dataset.campaignStart
            analytics.event('mvp_start_click', { source: source === 'hero' || source === 'how' || source === 'where' || source === 'promo' ? source : 'final' })
          } else if (link.matches('.cv6-login')) {
            analytics.event('mvp_login_click', { source: 'header' })
          } else if (link.matches('.brand')) {
            analytics.event('mvp_navigation_click', { target: 'landing' })
          } else if (link.hash === '#cv6-main') {
            analytics.event('mvp_navigation_click', { target: 'content' })
          } else if (link.closest('#cv6-navigation')) {
            const target = link.hash.slice(1)
            if (target === 'audience' || target === 'showcase' || target === 'pricing') analytics.event('mvp_navigation_click', { target })
          } else if (link.closest('footer, #cv6-project-dialog')) {
            analytics.event('mvp_document_click', {
              source: link.closest('footer') ? 'footer' : 'promo',
              target: link.pathname.endsWith('.pdf') ? 'offer_document' : 'privacy_document',
            })
          }
        }}
      >
        <div className="cv6-wrap">
          <a href="#cv6-main" className="cv6-skip">
            К содержимому
          </a>
          <header
            className="cv6-nav"
            onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false)
            }}
            onKeyDown={event => {
              if (event.key === 'Escape' && menuOpen) {
                setMenuOpen(false)
                menuButton.current?.focus()
              }
            }}
          >
            <Brand />
            <button
              type="button"
              ref={menuButton}
              className="cv6-menu"
              aria-label={menuOpen ? 'Закрыть меню' : 'Открыть меню'}
              aria-expanded={menuOpen}
              aria-controls="cv6-navigation"
              onClick={() => {
                if (!menuOpen) analytics.event('mvp_menu_open')
                setMenuOpen(!menuOpen)
              }}
            >
              {menuOpen ? <X size={24} aria-hidden="true" /> : <Menu size={24} aria-hidden="true" />}
            </button>
            <nav
              id="cv6-navigation"
              aria-label="Разделы лендинга"
              data-open={menuOpen}
              onClick={event => {
                if (menuOpen && event.target instanceof Element && event.target.closest('a')) {
                  setMenuOpen(false)
                  requestAnimationFrame(() => { menuButton.current?.focus({ preventScroll: true }); })
                }
              }}
            >
              <Text tagName="a" variant="body-accent-small" href="#audience">Аудитория</Text>
              <Text tagName="a" variant="body-accent-small" href="#showcase">Витрина</Text>
              <Text tagName="a" variant="body-accent-small" href="#pricing">Стоимость</Text>
            </nav>
            <Button className="cv6-login" tagName={Link} to="/app/" size="m" view="secondary-on-primary" aria-label="Войти в кабинет">
              <span>Войти<span className="cv6-login-suffix"> в кабинет</span></span>
            </Button>
          </header>
          <main id="cv6-main" tabIndex={-1}>
            <section className="cv6-hero" aria-labelledby="cv6-title">
              <div className="cv6-hero-copy">
                <Text tagName="h1" variant="display-large" id="cv6-title">
                  Находите <span>новых клиентов</span>
                </Text>
                <Text className="cv6-lead" variant="body-medium" tagName="p">
                  Показывайте рекламу абонентам билайна и приглашайте их на сайт, в приложение или мессенджер
                </Text>
                <div className="cv6-campaign-action">
                  <Button
                    tagName={Link}
                    to="/app/?start=campaign"
                    className="cv6-launch-button"
                    data-campaign-start="hero"
                    aria-describedby="cv6-campaign-eligibility"
                    view="primary"
                    size="l"
                  >
                    Запустить рекламу
                  </Button>
                  <Text tagName="small" variant="caption-medium" color="secondary" id="cv6-campaign-eligibility">
                    Доступно для&nbsp;ИП и&nbsp;юрлиц
                  </Text>
                </div>
              </div>
              <CarnicaHeroPoster />
            </section>
            <LocalAudience />
            <CarnicaHowItWorks />
            <CarnicaShowcase />
            <CarnicaPricing active={promoActive} />
            <CarnicaJourney promoActive={promoActive} />
          </main>
          <CarnicaJourneyFooter />
        </div>
      </div>
    </ThemeProvider>
  )
}
