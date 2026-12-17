import { platformName } from '../shared/brand.ts'
import { funnelCounterId } from '../shared/funnel-counter.ts'

const values = {
  surface: ['catalog', 'offer', 'search', 'nearby', 'bookmarks', 'brands', 'interests', 'promo', 'day', 'landing', 'direct', 'personal'],
  destination: ['beeline', 'partner', 'campaign', 'landing'],
  filter: ['category', 'city', 'location'],
  step: ['business', 'details', 'offer', 'audience', 'email', 'success'],
  target_step: ['business', 'details', 'offer', 'audience', 'email', 'success'],
  source: ['cabinet', 'receipt', 'copy', 'hero', 'header', 'how', 'where', 'promo', 'final', 'direct', 'back', 'progress', 'success', 'footer'],
  section: ['audience', 'showcase', 'pricing', 'faq', 'start', 'footer', 'hero', 'metrics', 'how', 'where', 'promo', 'final'],
  target: ['audience', 'showcase', 'pricing', 'content', 'how', 'where', 'login', 'offer_document', 'privacy_document', 'landing'],
  method: ['inn', 'file', 'lookup', 'manual', 'first', 'rebuild', 'automatic', 'skip', 'text', 'example', 'voice'],
  field: ['inn', 'phone', 'name', 'category', 'city', 'website', 'address', 'title', 'promo', 'discount', 'until', 'image', 'logo', 'wishes', 'unknown'],
  tone: ['red', 'green', 'blue', 'violet', 'magenta', 'teal', 'dark', 'light'],
  reason: ['required', 'format', 'range', 'length', 'invalid', 'type', 'size', 'decode', 'unsupported', 'recognition', 'storage'],
  result: ['success', 'error', 'empty'],
  question: ['price', 'format', 'website', 'audience', 'publication', 'results'],
  stage: ['email', 'code', 'offer', 'requisites', 'contract', 'moderation'],
  action: ['pause', 'play', 'resend', 'send', 'download', 'email', 'preview', 'add', 'remove', 'change', 'open', 'close'],
  generation: ['first', 'rebuild'],
  group: ['geography', 'gender', 'age', 'income', 'moment'],
  placement: ['app', 'web', 'partners', 'main', 'showcase', 'paid', 'rest', 'partner_cabinet_sidebar', 'partner_cabinet_mobile_menu'],
} as const
type Choice = { [K in keyof typeof values]?: typeof values[K][number] }
export type EventParams = Choice & {
  duration_ms?: number; address_count?: number; error_count?: number; choice?: number;
  reused?: boolean; online?: boolean; resumed?: boolean; has_image?: boolean; has_logo?: boolean; has_promo?: boolean; has_discount?: boolean; has_wishes?: boolean;
}

export const goals = [
  'market_link_click', 'market_view', 'market_offer_open', 'market_search', 'market_filter', 'market_more',
  'market_code_reveal', 'market_code_copy', 'market_partner_visit', 'market_signup_click',
  'market_login_click', 'market_panel_view', 'market_bookmark', 'market_terms_open', 'market_route', 'market_preferences_save',
  'staff_queue_view', 'staff_submission_view', 'staff_team_view', 'staff_review_saved', 'staff_offer_published', 'staff_offer_withdrawn',
  'mvp_landing_view', 'mvp_start_click', 'mvp_login_click', 'mvp_navigation_click', 'mvp_menu_open', 'mvp_section_view',
  'mvp_placement_select', 'mvp_video_toggle', 'mvp_faq_open', 'mvp_document_click',
  'mvp_special_open', 'mvp_special_attempt', 'mvp_special_error', 'mvp_special_submitted',
  'mvp_create_click', 'mvp_requisites_method', 'mvp_contract_action', 'mvp_signed_copy_result', 'mvp_invoice_click', 'mvp_public_offer_click',
  'mvp_login_error', 'mvp_preview_open', 'mvp_validation_error', 'mvp_requisites_view', 'mvp_contract_ready', 'mvp_contract_error',
  'mvp_login_view', 'mvp_code_sent', 'mvp_email_verified', 'mvp_company_confirmed', 'mvp_cabinet_view', 'mvp_statistics_view',
  'mvp_company_view', 'mvp_company_changed', 'mvp_promo_view', 'mvp_audience_mode', 'mvp_upload_result', 'mvp_submit_attempt', 'mvp_submit_error', 'mvp_campaign_submitted', 'mvp_receipt_view', 'mvp_ai_assistants_click',
  'v4_landing_view', 'v4_business_view', 'v4_details_view', 'v4_offer_view', 'v4_audience_view', 'v4_email_view', 'v4_success_view',
  'v4_login_view', 'v4_document_view', 'v4_section_view', 'v4_cta_click', 'v4_navigation_click', 'v4_placement_select',
  'v4_flow_start', 'v4_field_error', 'v4_lookup_start', 'v4_lookup_result', 'v4_lookup_cancel', 'v4_identify_complete',
  'v4_company_change', 'v4_address_change', 'v4_business_mode', 'v4_business_complete',
  'v4_generation_start', 'v4_generation_complete', 'v4_generation_leave', 'v4_offer_edit', 'v4_offer_field_change',
  'v4_upload_result', 'v4_assistant_request', 'v4_assistant_result', 'v4_assistant_undo', 'v4_voice_start', 'v4_voice_result',
  'v4_offer_complete', 'v4_audience_select', 'v4_wishes_change', 'v4_save_start', 'v4_save_result', 'v4_setup_complete',
  'v4_draft_restore', 'v4_draft_error', 'v4_step_leave', 'v4_step_back', 'v4_route_blocked', 'v4_flow_exit',
] as const
export type Goal = typeof goals[number]

export const pages = {
  '/': ['mvp_landing_view', platformName],
  '/v6': ['mvp_landing_view', platformName],
  '/app/': ['mvp_login_view', 'Вход'],
  '/app/company': ['mvp_company_view', 'Компания партнёра'],
  '/app/statistics': ['mvp_statistics_view', 'Статистика партнёра'],
  '/app/campaigns': ['mvp_cabinet_view', 'Кампании партнёра'],
  '/app/campaigns/new': ['mvp_promo_view', 'Оформление кампании'],
  '/app/campaigns/detail': ['mvp_receipt_view', 'Моя кампания'],
  '/app/staff': ['staff_queue_view', 'Заявки'],
  '/app/staff/detail': ['staff_submission_view', 'Проверка заявки'],
  '/app/staff/team': ['staff_team_view', 'Сотрудники'],
  '/market/': ['market_view', 'Лучшее рядом'],
  '/market/offer': ['market_view', 'Предложение витрины'],
  '/mvp': ['mvp_landing_view', 'Оформление кампании'],
  '/mvp/login': ['mvp_login_view', 'Вход партнёра'],
  '/mvp/new': ['mvp_cabinet_view', 'Кабинет партнёра'],
  '/mvp/new/promo': ['mvp_promo_view', 'Оформление промокампании'],
  '/mvp/done': ['mvp_receipt_view', 'Кампания на проверке'],
  '/v4': ['v4_landing_view', platformName],
  '/v4/create/business': ['v4_business_view', 'Информация о компании'],
  '/v4/create/details': ['v4_details_view', 'Данные компании'],
  '/v4/create/offer': ['v4_offer_view', 'Дизайн оффера'],
  '/v4/create/audience': ['v4_audience_view', 'Выбор клиентов'],
  '/v4/create/email': ['v4_email_view', 'Подтверждение почты'],
  '/v4/create/success': ['v4_success_view', 'Настройка завершена'],
  '/login': ['v4_login_view', 'Вход'],
  '/v4/offer': ['v4_document_view', 'Оферта'],
  '/v4/privacy': ['v4_document_view', 'Обработка данных'],
} as const
export type AnalyticsPage = keyof typeof pages

// Only fixed labels, flags and bounded counts may leave the application.
export function safeParams(input: EventParams) {
  const output: Record<string, string | number | boolean> = { product: 'campaign_v4', schema: 1 }
  for (const [key, value] of Object.entries(input)) {
    if (Object.hasOwn(values, key) && (values[key as keyof typeof values] as readonly unknown[]).includes(value)) output[key] = value
    else if (['reused', 'online', 'resumed', 'has_image', 'has_logo', 'has_promo', 'has_discount', 'has_wishes'].includes(key) && typeof value === 'boolean') output[key] = value
    else if (['duration_ms', 'address_count', 'error_count', 'choice'].includes(key) && typeof value === 'number' && Number.isFinite(value)) {
      const max = key === 'duration_ms' ? 86400000 : key === 'choice' ? 2 : 100
      output[key] = Math.min(max, Math.max(0, Math.round(value)))
    }
  }
  return output
}

type Delivery = (method: 'hit' | 'reachGoal', target: string, params: Record<string, unknown>) => void
export function createFunnelTracker(deliver: Delivery, now = Date.now) {
  let previous: AnalyticsPage | null = null
  let enteredAt = now()
  const pending: [Goal, EventParams][] = []
  const event = (goal: Goal, params: EventParams = {}) => {
    if (!goals.includes(goal)) return
    // The outbound banner also appears on cabinet screens without a funnel page view.
    if (!previous && goal !== 'mvp_ai_assistants_click') { pending.push([goal, params]); return }
    const step = previous?.startsWith('/v4/create/') ? previous.split('/').at(-1) as EventParams['step'] : undefined
    try { deliver('reachGoal', goal, { ...safeParams({ step, ...params }), product: goal.startsWith('market_') ? 'market' : goal.startsWith('staff_') ? 'staff' : goal.startsWith('mvp_') ? 'campaign_mvp' : 'campaign_v4' }) } catch { /* Analytics must never block setup. */ }
  }
  return {
    event,
    view(page: AnalyticsPage | null, params: EventParams = {}) {
      if (page === previous) return false
      if (previous?.startsWith('/v4/create/')) event('v4_step_leave', { step: previous.split('/').at(-1) as EventParams['step'], duration_ms: now() - enteredAt })
      const referer = previous ?? ''
      previous = page
      enteredAt = now()
      if (!page) return false
      try { deliver('hit', page, { title: pages[page][1], referer }) } catch { /* No dependency on the tracker. */ }
      // Каталог и карточка — отдельные просмотры, но вход на витрину один.
      if (!page.startsWith('/market/') || !referer.startsWith('/market/')) event(pages[page][0], params)
      for (const [goal, detail] of pending.splice(0)) event(goal, detail)
      return true
    },
  }
}

type Ym = ((...args: unknown[]) => void) & { a?: unknown[][]; l?: number }
const config = { ...import.meta.env }
const counter = funnelCounterId(config)
const landingPath = /^\/(?:v6\/?)?$/
const marketPath = /^\/market(?:\/offer\/[^/]+)?\/?$/i
type Scope = 'public' | 'partner' | 'legacy'
let active: Scope | null = null

function scopeFor({ pathname, search }: Pick<Location, 'pathname' | 'search'>): Scope | null {
  if (landingPath.test(pathname) || marketPath.test(pathname)) return 'public'
  const staffLogin = /^\/app\/staff(?:[/?]|$)/.test(new URLSearchParams(search).get('return') ?? '')
  const partnerPage = /^\/app\/(?:company|materials|statistics|campaigns(?:\/[^/]+)?)\/?$/.test(pathname)
  if (partnerPage || (!staffLogin && /^\/app\/?$/.test(pathname))) return 'partner'
  // По умолчанию прежние экраны и кабинет сотрудника исключены из воронки.
  return config.VITE_METRIKA_ID && counter !== 115140394 ? 'legacy' : null
}

export function syncCounterScope(location: Pick<Location, 'pathname' | 'search'> | null) {
  const scope = location && scopeFor(location)
  if (active && active !== scope) {
    active = null
    try { (window as Window & { ym?: Ym }).ym?.(counter, 'destruct') } catch { /* Переход не зависит от Метрики. */ }
  }
  return scope
}

export function acquisitionTags(search: string) {
  const query = new URLSearchParams(search)
  const safe = new URLSearchParams()
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'yclid']) {
    const value = query.get(key)
    if (value && /^[\p{L}\p{N}_.~-]{1,100}$/u.test(value)) safe.set(key, value)
  }
  return safe.size ? '?' + safe.toString() : ''
}
// Карта кликов читает фактический URL, даже когда hit получил очищенный адрес.
export function allowPublicClick({ pathname, search, hash }: Pick<Location, 'pathname' | 'search' | 'hash'>) {
  const landing = landingPath.test(pathname)
  if (landing ? !['', '#audience', '#showcase', '#pricing', '#cv6-main'].includes(hash)
    : hash || !/^\/market(?:\/offer\/[a-z0-9-]+)?\/?$/i.test(pathname)) return false
  const allowed = new URLSearchParams(acquisitionTags(search))
  const query = new URLSearchParams(search)
  for (const [key, value] of query) {
    if (!landing && key === 'view' && ['search', 'nearby', 'bookmarks', 'brands', 'interests'].includes(value)) continue
    if (allowed.get(key) !== value) return false
  }
  return true
}

export const analytics = createFunnelTracker((method, target, params) => {
  if (config.VITE_METRIKA_DEBUG === 'true' && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('metrika-debug', { detail: { method, target, params } }))
  }
  if (typeof window === 'undefined') return
  const { hostname, origin, search, pathname } = window.location
  if (['localhost', '127.0.0.1', '[::1]'].includes(hostname) || hostname.endsWith('.localhost')) return
  const scope = syncCounterScope(window.location)
  if (!counter || !scope) return
  const isPublic = scope === 'public'
  const market = method === 'hit' ? target.startsWith('/market/') : target.startsWith('market_')
  if (market !== marketPath.test(pathname)) return
  if (scope === 'partner' && !target.startsWith(method === 'hit' ? '/app/' : 'mvp_')) return
  if (!active && method !== 'hit' && target !== 'mvp_ai_assistants_click') return
  const browser = window as Window & { ym?: Ym; dataLayer?: unknown[] }
  if (!browser.ym) {
    const queue: Ym = (...args) => { (queue.a ??= []).push(args) }
    queue.l = Date.now()
    browser.ym = queue
  }
  if (method === 'hit') {
    let referer = ''
    try { if (document.referrer) referer = new URL(document.referrer).origin + '/' } catch { /* Пустой источник. */ }
    if (typeof params.referer === 'string' && params.referer) referer = origin + params.referer
    params = { ...params, referer }
    target = origin + target + (isPublic ? acquisitionTags(search) : '')
  }
  if (!active) {
    if (isPublic) browser.dataLayer ??= []
    browser.ym(counter, 'init', {
      defer: true, trackHash: false, sendTitle: false, accurateTrackBounce: true,
      url: method === 'hit' ? target : origin + '/app/', referrer: params.referer ?? '',
      clickmap: isPublic && { filter: () => allowPublicClick(window.location) },
      trackLinks: isPublic, webvisor: isPublic,
      ...(isPublic && { ssr: true, ecommerce: 'dataLayer' }),
    })
    active = scope
    const tag = 'https://mc.yandex.ru/metrika/tag.js'
    if (!Array.from(document.scripts).some(script => script.src.split('?')[0] === tag)) {
      const script = document.createElement('script')
      script.async = true
      script.src = tag + '?id=' + String(counter)
      document.head.append(script)
    }
  }
  browser.ym(counter, method, target, params)
})
