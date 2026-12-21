import { Component, StrictMode, Suspense, lazy, useEffect, useLayoutEffect, type ReactNode } from 'react'
import { partnerPreviewHash, staffPreviewHash } from '../shared/market'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Navigate, NavigationType, Route, Routes, useLocation, useNavigationType } from 'react-router'
import { MotionConfig } from 'motion/react'
import { migratePrototypeUrl } from './legacy-routes'
import { platformName } from '../shared/brand'
import { analytics, syncCounterScope, pages, type AnalyticsPage } from './analytics'
import { QueryClientProvider } from '@tanstack/react-query'
import '../../design-system/tokens.css'
import '../../design-system/components.css'
import './app.css'
import { queryClient, useCampaigns } from './api'
// каждый экран — своим файлом сборки: лендинг не тянет кабинет и графики
const Landing = lazy(() => import('./screens/Landing'))
const LandingV2 = lazy(() => import('./screens/LandingV2'))
const LandingV4 = lazy(() => import('./screens/LandingV4'))
const LandingV5 = lazy(() => import('./screens/LandingV5'))
const LandingV6 = lazy(() => import('./screens/LandingV6'))
const SalesCabinet = lazy(() => import('./screens/SalesCabinet'))
const StaffTeam = lazy(() => import('./screens/StaffTeam'))
const V4Staff = lazy(() => import('./screens/V4Staff'))
const LandingV3 = lazy(() => import('./screens/LandingV3'))
const Build = lazy(() => import('./screens/Build'))
const Market = lazy(() => import('./screens/Market'))
const MarketOfferPage = lazy(() => import('./screens/MarketOfferPage'))
const NearV2 = lazy(() => import('./screens/NearV2'))
const mvp = () => import('./screens/Mvp')
const mvpSession = () => import('./screens/MvpSession')
const MvpShell = lazy(() => mvpSession().then(m => ({ default: m.MvpShell })))
const MvpLogin = lazy(() => mvpSession().then(m => ({ default: m.MvpLogin })))
const MvpPromo = lazy(() => mvp().then(m => ({ default: m.MvpPromo }))), MvpDone = lazy(() => mvp().then(m => ({ default: m.MvpDone })))
const PartnerStatistics = lazy(() => import('./screens/PartnerStatistics'))
const PartnerCampaigns = lazy(() => mvp().then(m => ({ default: m.PartnerCampaigns })))
const PartnerMaterials = lazy(() => import('./screens/PartnerMaterials'))
const PartnerCompany = lazy(() => mvp().then(m => ({ default: m.PartnerCompany })))
const entry = () => import('./screens/Entry'), flow = () => import('./screens/Flow'), cab = () => import('./screens/Cabinet')
const Inn = lazy(() => entry().then(m => ({ default: m.Inn }))), Login = lazy(() => entry().then(m => ({ default: m.Login })))
const Approve = lazy(() => flow().then(m => ({ default: m.Approve }))), Checkout = lazy(() => flow().then(m => ({ default: m.Checkout })))
const Consent = lazy(() => flow().then(m => ({ default: m.Consent }))), Launch = lazy(() => flow().then(m => ({ default: m.Launch })))
const Reach = lazy(() => flow().then(m => ({ default: m.Reach })))
const Balance = lazy(() => cab().then(m => ({ default: m.Balance }))), Campaigns = lazy(() => cab().then(m => ({ default: m.Campaigns })))
const Company = lazy(() => cab().then(m => ({ default: m.Company }))), Connections = lazy(() => cab().then(m => ({ default: m.Connections })))
const Docs = lazy(() => cab().then(m => ({ default: m.Docs }))), Help = lazy(() => cab().then(m => ({ default: m.Help })))
const Stats = lazy(() => cab().then(m => ({ default: m.Stats })))
import { Brand, DemoMenu, Toaster, screenName } from './ui'

function Offer() {
  return (
    <div className="bl-page wrap">
      <header className="bl-header"><div className="bl-header__side"><Brand /></div></header>
      <section className="bl-section">
        <h1 className="bl-h1" style={{ marginBottom: 24 }}>оферта на размещение рекламы</h1>
        <p className="bl-body bl-secondary" style={{ maxWidth: 'var(--text-max)' }}>Текст оферты готовят юристы. Здесь заглушка: предмет — размещение рекламных материалов на поверхностях билайна с оплатой за клики, целевые действия или комиссией с продаж; акцепт — отметка в кабинете или подтверждение через бизнес-ID; закрывающие документы — через ЭДО.</p>
      </section>
    </div>
  )
}

function PublicDocument({ privacy = false }: { privacy?: boolean }) {
  return <div className="v3-v2-theme bl-page wrap">
    <header className="bl-header"><Brand/><Link className="bl-btn" to="/">На главную</Link></header>
    <main className="bl-section bl-stack">
      <h1 className="bl-h1">{privacy ? 'Обработка персональных данных' : 'Оферта на размещение рекламы'}</h1>
      {privacy ? <p className="bl-body bl-secondary">Документ пока не опубликован. Добавим его после утверждения</p> : <a className="bl-btn bl-btn--primary" href={`${import.meta.env.BASE_URL}docs/oferta_0.1.pdf`} target="_blank" rel="noopener noreferrer">Открыть оферту (PDF)</a>}
    </main>
  </div>
}

// «Статистика» в меню кабинета — последняя запущенная кампания
function LatestStats() {
  const live = useCampaigns().find(c => c.launchedAt || c.status === 'moderation')
  return live ? <Navigate to={`/cab/stats/${live.id}`} replace /> : <Stats />
}

function LegacyFormats() {
  const { search } = useLocation()
  return <Navigate replace to={{pathname:'/app/campaigns/new',search}}/>
}

// Новый экран открывается сверху, а заголовок вкладки называет экран
function OnRoute() {
  const location = useLocation()
  const { pathname, search, hash } = location
  const state = location.state as { fromLanding?: boolean; partnerPreview?: boolean } | null
  const fromLanding = state?.fromLanding
  const cabinetPreview = pathname.startsWith('/market/offer/') &&
    (hash === staffPreviewHash || hash === partnerPreviewHash || state?.partnerPreview === true)
  const navigation = useNavigationType()
  const market = /^\/market(?:\/offer\/[^/]+)?\/?$/i.test(pathname)
  // Остановить запись публичной страницы до показа формы входа или кабинета.
  useLayoutEffect(() => { syncCounterScope(cabinetPreview ? null : window.location) }, [pathname, search, cabinetPreview])
  useEffect(() => {
    if (cabinetPreview) {
      analytics.view(null)
      return
    }
    if (market) {
      const detail = pathname.toLowerCase().startsWith('/market/offer/') || !!new URLSearchParams(search).get('offer')
      const entered = analytics.view(detail ? '/market/offer' : '/market/', { surface: detail ? 'offer' : 'catalog' })
      if (entered && navigation === NavigationType.Push && fromLanding) {
        analytics.event('market_link_click', { surface: 'landing' })
      }
      return
    }
    if (pathname === '/app' || pathname.startsWith('/app/')) return // Guarded screens track only after authorization.
    if (pathname.startsWith('/v4/create')) return
    const page = pathname === '/v6/' ? '/v6' : pathname
    const tracked = Object.hasOwn(pages, page) && (pathname !== '/login' || new URLSearchParams(search).get('from') === 'v4')
    analytics.view(tracked ? page as AnalyticsPage : null)
  }, [pathname, search, market, navigation, fromLanding, cabinetPreview])
  useEffect(() => {
    if (!/^\/market(?:\/|$)/.test(pathname)) scrollTo(0, 0)
    if (pathname === '/near-v2') { document.title = 'Лучшее рядом · версия 2 · билайн'; return }
    if (/^\/v5\/?$/.test(pathname)) { document.title = `${platformName} · версия 5`; return }
    if (pathname === '/app/sales') { document.title = `Продажи · ${platformName}`; return }
    if (pathname === '/app/staff/team') { document.title = `Сотрудники · ${platformName}`; return }
    if (pathname.startsWith('/app/staff')) { document.title = `Кабинет сотрудника · ${platformName}`; return }
    const name = pathname === '/app/statistics' ? 'Статистика' : pathname === '/app/materials' ? 'Офлайн-материалы' : pathname.startsWith('/v4/create') ? 'создание кампании' : pathname === '/v4/privacy' ? 'Обработка персональных данных' : pathname === '/v4/offer' ? 'Оферта' : screenName(pathname)?.replace(/^[\d.]+ · /, '')
    document.title = (pathname === '/' || /^\/v6\/?$/.test(pathname)) ? platformName : pathname === '/v4' ? `${platformName} · версия 4` : pathname === '/v3' ? `${platformName} · версия 3` : pathname === '/v1' || pathname === '/v2' || pathname === '/mvp' ? platformName : pathname.startsWith('/market') ? 'Лучшее рядом · билайн' : `${name ?? (pathname === '/app/campaigns/new' || pathname.startsWith('/mvp/new') ? 'новая кампания' : pathname === '/mvp/login' ? 'вход' : pathname === '/mvp/done' ? 'кампания на проверке' : 'кабинет')} · ${platformName}`
  }, [pathname])
  return null
}

// Ошибка запроса при отрисовке (кампания не найдена, сервер недоступен) — понятный экран вместо белого
class Failsafe extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null }
  static getDerivedStateFromError(e: unknown) { return { error: e && typeof e === 'object' && 'message' in e && typeof e.message === 'string' ? e.message : 'сервер не ответил' } }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="bl-page wrap"><section className="bl-section pad bl-stack" style={{ marginTop: 48, maxWidth: 640, ['--bl-gap' as string]: '16px' }}>
        <h1 className="bl-h2">не получилось открыть экран</h1>
        <p className="bl-body bl-secondary">Обновите страницу, чтобы попробовать ещё раз.</p>
        <div><button className="bl-btn bl-btn--primary" onClick={() => { location.reload(); }}>Обновить страницу</button></div>
      </section></div>
    )
  }
}

migratePrototypeUrl()
// Убираем код из адреса до запуска счётчиков. Источник сохраняется на сервере до входа.
const landingURL = new URL(location.href)
const referralCode = landingURL.searchParams.get('ref')
if (referralCode && /^[\w-]{24}$/.test(referralCode) && ['/', '/app/', '/app'].includes(location.pathname)) {
  landingURL.searchParams.delete('ref')
  history.replaceState(history.state, '', landingURL)
  const base = (import.meta.env.VITE_API_URL ?? '/api').replace(/\/$/, '')
  void fetch(base + '/mvp/referral', {
    method:'POST', credentials:'include', keepalive:true, headers:{'Content-Type':'application/json'},
    body:JSON.stringify({code:referralCode}),
  }).catch(() => { /* Недоступность статистики не мешает входу. */ })
}
window.addEventListener('vite:preloadError', event => {
  // An old tab can request a retired chunk after a release. Retry this URL once per minute.
  try {
    const key = 'last-module-reload'
    if (Date.now() - Number(sessionStorage.getItem(key)) < 60_000) return
    sessionStorage.setItem(key, String(Date.now()))
  } catch { return }
  event.preventDefault()
  location.reload()
})
window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#/')) {
    migratePrototypeUrl()
    window.dispatchEvent(new PopStateEvent('popstate'))
  }
})
const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Не найден контейнер приложения')
createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <OnRoute />
          <Failsafe>
            <Suspense fallback={<div className="bl-page wrap" aria-busy="true" />}>
              <Routes>
                <Route path="/" element={<LandingV6 />} />
                <Route path="/v1" element={<Landing />} />
                <Route path="/v2" element={<LandingV2 />} />
                <Route path="/v3" element={<LandingV3 />} />
                <Route path="/v4" element={<LandingV4 />} />
                <Route path="/v5" element={<LandingV5 />} />
                <Route path="/v6" element={<LandingV6 />} />
                <Route path="/v4/create/:stage?" element={<Navigate to="/app/?start=campaign" replace/>} />
                <Route path="/v4/offer" element={<PublicDocument />} />
                <Route path="/v4/privacy" element={<PublicDocument privacy />} />
                <Route path="/mvp" element={<LandingV2 />} />
                <Route element={<MvpShell/>}>
                <Route path="/app/sales" element={<SalesCabinet/>}/>
                <Route path="/app/staff/team" element={<StaffTeam/>}/>
                <Route path="/app/staff/contract/:contractId" element={<V4Staff/>}/>
                <Route path="/app/staff/offers/:offerKey?" element={<V4Staff/>}/>
                <Route path="/app/staff/:id?" element={<V4Staff/>}/>
                <Route path="/app/" element={<MvpLogin />} />
                <Route path="/app/materials" element={<PartnerMaterials />} />
                <Route path="/app/company" element={<PartnerCompany />} />
                <Route path="/app/statistics" element={<PartnerStatistics />} />
                <Route path="/app/campaigns" element={<PartnerCampaigns />} />
                <Route path="/app/campaigns/formats" element={<LegacyFormats />} />
                <Route path="/app/campaigns/new" element={<MvpPromo />} />
                <Route path="/app/campaigns/:id" element={<MvpDone />} />
                </Route>
                <Route path="/login" element={<Login />} />
                <Route path="/inn" element={<Inn />} />
                <Route path="/consent" element={<Consent />} />
                <Route path="/c/:id/reach" element={<Reach />} />
                <Route path="/c/:id/build" element={<Build />} />
                <Route path="/c/:id/checkout" element={<Checkout />} />
                <Route path="/c/:id/launch" element={<Launch />} />
                <Route path="/approve/:token" element={<Approve />} />
                <Route path="/cab/stats" element={<LatestStats />} />
                <Route path="/cab/stats/:id" element={<Stats />} />
                <Route path="/cab/campaigns" element={<Campaigns />} />
                <Route path="/cab/connections" element={<Connections />} />
                <Route path="/cab/balance" element={<Balance />} />
                <Route path="/cab/docs" element={<Docs />} />
                <Route path="/cab/company" element={<Company />} />
                <Route path="/cab/help" element={<Help />} />
                <Route path="/offer" element={<Offer />} />
                <Route path="/market" element={<Market />}>
                  <Route path="offer/:id" element={<MarketOfferPage />}/>
                </Route>
                <Route path="/near-v2" element={<NearV2 />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              <DemoMenu />
            </Suspense>
          </Failsafe>
          <Toaster />
        </BrowserRouter>
      </MotionConfig>
    </QueryClientProvider>
  </StrictMode>,
)
