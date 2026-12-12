import { useEffect, useRef, useState } from 'react'
import { IconBurgerMenu, IconCloseRoundStroked } from '@carnica/graphics'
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

export default function LandingV6() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [promoActive, setPromoActive] = useState(() => Date.now() < promotionEndsAt)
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
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView()
  }, [])

  return (
    <ThemeProvider initialTheme="light" className="carnica-theme">
      <div
        className="cv6"
        onClickCapture={(event) => {
          const link = event.target instanceof Element && event.target.closest('a')
          if (link && link.hasAttribute('data-campaign-start')) {
            const source = link.dataset.campaignStart
            analytics.event('mvp_start_click', { source: source === 'hero' || source === 'how' || source === 'where' || source === 'promo' ? source : 'final' })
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
            <Button
              type="button"
              ref={menuButton}
              className="cv6-menu"
              view="secondary-on-primary"
              size="m"
              onlyIcon
              iconLeft={menuOpen ? IconCloseRoundStroked : IconBurgerMenu}
              aria-label={menuOpen ? 'Закрыть меню' : 'Открыть меню'}
              aria-expanded={menuOpen}
              aria-controls="cv6-navigation"
              onClick={() => { setMenuOpen(!menuOpen); }}
            />
            <nav
              id="cv6-navigation"
              aria-label="Разделы лендинга"
              data-open={menuOpen}
              onClick={() => { setMenuOpen(false); }}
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
