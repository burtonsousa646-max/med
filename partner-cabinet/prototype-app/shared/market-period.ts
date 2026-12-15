import { dayDate, dayMs, moscowDay, periodStart, type MarketResponseReport } from './cabinet-dashboard.ts'

export type MarketWindow = NonNullable<MarketResponseReport['comparison']>
export type MarketBucket = MarketWindow['series'][number]
export type MarketRange = Pick<MarketWindow, 'startAt' | 'endAt'> & { step: number }

export const isoDay = (day: number) => dayDate(day).toISOString().slice(0, 10)
function readDay(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN
  const day = Date.parse(value) / dayMs
  return Number.isInteger(day) && isoDay(day) === value ? day : NaN
}

export function marketPeriod(params: URLSearchParams, now = Date.now()) {
  const today = moscowDay(now)
  const compare = params.get('compare') ?? '0'
  if (compare !== '0' && compare !== '1') return null
  let days: number, startAt: number, endAt: number
  if (params.has('from') || params.has('to')) {
    if (params.has('days')) return null
    const from = readDay(params.get('from')), to = readDay(params.get('to'))
    days = to - from + 1
    if (!Number.isInteger(days) || from < 0 || to > today || days < 1 || days > 90) return null
    startAt = periodStart(today - from + 1, now)
    endAt = Math.min(now, startAt + days * dayMs - 1)
  } else {
    const value = params.get('days') ?? '7'
    if (!['1', '7', '30', '90'].includes(value)) return null
    days = Number(value)
    startAt = periodStart(days, now)
    endAt = now
  }
  const step = days === 1 ? dayMs / 24 : dayMs
  const offset = days * dayMs
  return {
    current: { startAt, endAt, step },
    previous: compare === '1' ? { startAt: startAt - offset, endAt: endAt - offset, step } : undefined,
  }
}

export type MarketPeriod = NonNullable<ReturnType<typeof marketPeriod>>
export const emptyCounts = () => ({ opens: 0, reveals: 0, sites: 0, routes: 0, marketShows: 0, marketClicks: 0 })
export type MarketCounts = ReturnType<typeof emptyCounts>
export function addCounts(sum: MarketCounts, row: MarketCounts) {
  sum.opens += row.opens
  sum.reveals += row.reveals
  sum.sites += row.sites
  sum.routes += row.routes
  sum.marketShows += row.marketShows
  sum.marketClicks += row.marketClicks
  return sum
}

// Сохраняем дневную сводку для клиентов прежней версии отчёта.
export function dailySummary(range: MarketRange, series: MarketBucket[]) {
  const daily = new Map<number, MarketResponseReport['daily'][number]>()
  for (const point of series) {
    const clicks = point.reveals + point.sites + point.routes
    if (!clicks && !point.opens) continue
    const day = moscowDay(range.startAt + point.index * range.step)
    const row = daily.get(day) ?? { day, opens: 0, clicks: 0 }
    row.opens += point.opens
    row.clicks += clicks
    daily.set(day, row)
  }
  return [...daily.values()].sort((a, b) => a.day - b.day)
}
