import { dayDate, moscowDay, dayMs, type MarketResponseReport } from '../../shared/cabinet-dashboard'
import { addCounts, emptyCounts, type MarketCounts, type MarketWindow } from '../../shared/market-period'

export const metrics = {
  marketShows: ['Показы', 'Показы на витрине', 'Показ засчитывается, если клиент видел хотя бы половину карточки в течение секунды или открыл её из ленты.'],
  ctr: ['CTR витрины', 'CTR витрины', 'Доля показов, после которых клиент открыл карточку с витрины. Если показов нет, CTR не рассчитывается.'],
  opens: ['Просмотры', 'Просмотры карточек', 'Учитываем открытия с витрины и по прямой ссылке. Просмотры из кабинета исключаем.'],
  actions: ['Действия', 'Действия клиентов', 'Сумма открытий промокода, переходов на сайт и построенных маршрутов.'],
  reveals: ['Открыли код', 'Открытия промокода', 'Сколько раз клиенты открыли промокод в карточке.'],
  sites: ['На сайт', 'Переходы на сайт', 'Сколько раз клиенты перешли из карточки на сайт партнёра.'],
  routes: ['Маршрут', 'Открытия маршрута', 'Сколько раз клиенты выбрали маршрут до точки продаж.'],
  marketClicks: ['С витрины', 'Переходы с витрины', 'Переход учитываем в день и час показа карточки на витрине.'],
}
export type Metric = keyof typeof metrics
export const isMetric = (key: unknown): key is Metric => typeof key === 'string' && Object.hasOwn(metrics, key)
export const metricKeys = Object.keys(metrics).filter(isMetric)
export const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })
export const localDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Moscow' })
const date = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const dayLabel = (day: number) => date.format(dayDate(day)).replace(/\.$/, '')
export const timeLabel = (ms: number) => new Intl.DateTimeFormat('ru-RU', { timeStyle: 'short', timeZone: 'Europe/Moscow' }).format(ms)
export const spanLabel = (start: number, end: number) => start === end ? dayLabel(start) : dayLabel(start) + ' – ' + dayLabel(end)
export const titleOf = (row: MarketWindow['items'][number]) => row.title.trim() || row.code || 'Кампания'
export type Selection = [number, number]
export type View = {
  cards: Metric[]
  columns: Metric[]
  metric: Metric
  bars: boolean
  donut: boolean
  compare: boolean
  channel: string
  campaign: string
}
export type SavedView = { name: string; settings: View; period: string }
export const overview: View = {
  cards: ['marketShows', 'ctr', 'opens', 'actions'],
  columns: ['opens', 'actions', 'reveals', 'sites', 'routes', 'marketShows', 'ctr'],
  metric: 'opens', bars: false, donut: true, compare: false, channel: '', campaign: '',
}
export const presets: { id: string; label: string; hint: string; settings: View }[] = [
  { id: 'overview', label: 'Сводка по кампаниям', hint: 'Показы, CTR, просмотры и действия', settings: overview },
  { id: 'online', label: 'Переходы на сайт', hint: 'Только онлайн-кампании',
    settings: { ...overview, channel: 'online', metric: 'sites', cards: ['marketShows', 'opens', 'reveals', 'sites'] } },
  { id: 'places', label: 'Маршруты до точек продаж', hint: 'Кампании с адресами',
    settings: { ...overview, channel: 'places', metric: 'routes', cards: ['marketShows', 'opens', 'reveals', 'routes'] } },
]
export const customReport = 'Свой отчёт'
export const savedId = (name: string) => 'saved:' + name

function validList(value: unknown, limit: number) {
  return Array.isArray(value) && value.length > 0 && value.length <= limit && value.every(isMetric) && new Set(value).size === value.length
}
export function readViews(key: string): SavedView[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(data)) return []
    return data.filter((entry: SavedView | null): entry is SavedView => {
      const v = entry?.settings
      return !!entry && typeof entry.name === 'string' && !!entry.name.trim() && typeof entry.period === 'string' &&
        !!v && validList(v.cards, 5) && validList(v.columns, metricKeys.length) && isMetric(v.metric) &&
        ['', 'online', 'places'].includes(v.channel) && typeof v.campaign === 'string' &&
        [v.bars, v.donut, v.compare].every(item => typeof item === 'boolean')
    })
  } catch { return [] }
}

export function valueOf(key: Metric, row: MarketCounts) {
  if (key === 'ctr') return row.marketShows ? row.marketClicks * 100 / row.marketShows : null
  return key === 'actions' ? row.reveals + row.sites + row.routes : row[key]
}
export const format = (key: Metric, value: number | null) => value === null ? '—' : number.format(value) + (key === 'ctr' ? '%' : '')
export const trackingSince = (report: MarketResponseReport, key: Metric) =>
  ['marketShows', 'marketClicks', 'ctr'].includes(key) ? report.impressionSince : report.since
export function delta(key: Metric, now: number | null, before: number | null) {
  if (now === null || before === null || (!before && key !== 'ctr')) return ''
  const value = key === 'ctr' ? now - before : (now / before - 1) * 100
  return (value > 0 ? '↑ ' : value < 0 ? '↓ ' : '') + number.format(Math.abs(value)) + (key === 'ctr' ? ' п. п.' : '%')
}

export function aggregate(win: MarketWindow, view: View, bounds: Selection | null, skip: number) {
  const first = moscowDay(win.startAt), last = moscowDay(win.endAt)
  const hourly = first === last, step = hourly ? dayMs / 24 : dayMs
  const length = Math.floor((win.endAt - win.startAt) / step) + 1 - skip
  const from = Math.min(bounds?.[0] ?? 0, length - 1), to = Math.min(bounds?.[1] ?? length - 1, length - 1)
  const offers = win.items.filter(row => !view.channel || row.online === (view.channel === 'online'))
  const rows = offers.filter(row => !view.campaign || row.id === view.campaign).map(row => ({ ...row, ...emptyCounts() }))
  const byId = new Map(rows.map(row => [row.id, row]))
  const slots = Array.from({ length }, (_, index) => {
    const start = win.startAt + (index + skip) * step
    return { start, end: Math.min(start + step - 1, win.endAt), label: hourly ? timeLabel(start) : dayLabel(first + index), ...emptyCounts() }
  })
  for (const point of win.series) {
    const row = byId.get(point.id)
    const index = point.index - skip
    if (!row || !slots[index]) continue
    addCounts(slots[index], point)
    if (index >= from && index <= to) addCounts(row, point)
  }
  const start = slots[from].start, end = slots[to].end
  const label = hourly ? dayLabel(first) + ', ' + timeLabel(start) + ' – ' + timeLabel(end) : spanLabel(first + from, first + to)
  return { rows, offers, slots, from, to, start, end, label, hourly, totals: rows.reduce<MarketCounts>(addCounts, emptyCounts()) }
}
export type Summary = ReturnType<typeof aggregate>
export function cell(row: Summary['rows'][number], key: Metric) {
  if (key === 'sites' && row.hasWebsite === false && !row.sites) return 'Нет ссылки'
  if (key === 'routes' && row.online && !row.routes) return '—'
  return format(key, valueOf(key, row))
}
export function exportCsv(rows: Summary['rows'], columns: Metric[], stamp: string, report: MarketResponseReport, end: number) {
  const text = [['Предложение', 'Промокод', ...columns.map(key => metrics[key][0])],
    ...rows.map(row => [titleOf(row), row.code, ...columns.map(key => end < trackingSince(report, key) ? '—' : cell(row, key))])]
    .map(row => row.map(field => '"' + (/^\s*[=+@-]/.test(field) ? "'" : '') + field.replaceAll('"', '""') + '"').join(';')).join('\r\n')
  const link = document.createElement('a')
  link.download = 'Статистика ' + stamp + '.csv'
  link.href = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' }))
  link.click()
  setTimeout(() => { URL.revokeObjectURL(link.href) }, 1000)
}
