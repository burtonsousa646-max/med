import { ChartColumn, ChartLine, Info, RotateCcw } from 'lucide-react'
import type { MarketResponseReport } from '../../shared/cabinet-dashboard'
import { Select } from '../ui'
import { CabinetTrend } from './CabinetTrend'
import { delta, format, localDate, isMetric, metricKeys, metrics, number, trackingSince, valueOf, type Metric, type Selection, type Summary, type View } from './partner-statistics'

type Props = {
  report: MarketResponseReport
  current: Summary
  previous?: Summary
  view: View
  change: (view: Partial<View>) => void
}

export function Metrics({ report, current, previous, view, change }: Props) {
  return <section className="ps-metrics" aria-label="Сводка">
    {view.cards.map(key => {
      const since = trackingSince(report, key)
      const now = current.end < since ? null : valueOf(key, current.totals)
      const before = previous && previous.start >= since && previous.rows.length ? valueOf(key, previous.totals) : null
      const diff = delta(key, now, before)
      return <button key={key} aria-pressed={key === view.metric} onClick={() => { change({ metric: key }) }}>
        <span>{metrics[key][0]}</span><div><strong>{format(key, now)}</strong>
          {diff && <small data-sign={Math.sign((now ?? 0) - (before ?? 0))}>{diff}</small>}
        </div>
      </button>
    })}
  </section>
}

export function TimeScale({ current, values, setBounds }: {
  current: { from: number; to: number; slots: { label:string }[] }; values: (number | null)[]; setBounds: (value: Selection | null) => void
}) {
  const { from, to, slots } = current
  const last = slots.length - 1
  const max = Math.max(1, ...values.map(value => value ?? 0))
  const left = 100 * from / last, right = 100 - 100 * to / last
  return <div className="ps-scale">
    <div className="ps-mini" aria-hidden="true">
      <svg viewBox={'0 0 ' + String(slots.length) + ' 32'} preserveAspectRatio="none">
        {values.map((value, i) => value !== null && <rect key={i} x={i} y={31 - value / max * 28} width={1} height={1 + value / max * 28}/>)}
      </svg>
      <span style={{ left: String(left) + '%', right: String(right) + '%' }}/>
    </div>
    <input type="range" min={0} max={last} value={from} aria-label="Начало интервала" aria-valuetext={slots[from].label}
      onChange={event => { setBounds([Math.min(to, Number(event.target.value)), to]) }}/>
    <input type="range" min={0} max={last} value={to} aria-label="Конец интервала" aria-valuetext={slots[to].label}
      onChange={event => { setBounds([from, Math.max(from, Number(event.target.value))]) }}/>
  </div>
}

const plurals = new Intl.PluralRules('ru')
function ctrNote({ marketClicks, marketShows }: Summary['totals']) {
  const count = plurals.select(marketClicks)
  const clicks = count === 'one' ? 'переход' : count === 'few' ? 'перехода' : 'переходов'
  const shows = plurals.select(marketShows) === 'one' ? 'показа' : 'показов'
  return <><strong>{number.format(marketClicks)} {clicks} из {number.format(marketShows)} {shows}.</strong> Прямые открытия карточки в CTR не входят.</>
}

export function Trend({ current, previous, report, view, change, setBounds }: Props & { setBounds: (value: Selection | null) => void }) {
  const { metric, bars } = view
  const { from, to, slots, hourly } = current
  const since = trackingSince(report, metric)
  const comparable = previous && previous.end >= since && previous.rows.length > 0
  const values = slots.map(slot => slot.end < since ? null : valueOf(metric, slot))
  const points = slots.slice(from, to + 1).map((slot, index) => {
    const prior = previous?.slots[index + from]
    return { date: slot.label, current: values[index + from], priorDate: prior?.label,
      previous: prior && prior.end >= since ? valueOf(metric, prior) : null }
  })
  const series = [{ key: 'current' as const, label: metrics[metric][0], color: 'var(--ps-blue)' }]
  const comparison = { key: 'previous' as const, label: 'Ранее', color: 'var(--ps-previous)', dashed: true }
  const empty = points.every(point => point.current === null && (!comparable || point.previous === null))
  return <section className="crm-card ps-trend" aria-label="Динамика">
    <div className="ps-head"><h2>{metrics[metric][1]}</h2><div className="ps-tools">
      <Select aria-label="Показатель графика" value={metric} onChange={event => {
        if (isMetric(event.target.value)) change({ metric: event.target.value })
      }}>{metricKeys.map(key => <option key={key} value={key}>{metrics[key][0]}</option>)}</Select>
      <div className="ps-switch">
        <button aria-pressed={!bars} aria-label="Линия" onClick={() => { change({ bars: false }) }}><ChartLine size={17}/></button>
        <button aria-pressed={bars} aria-label="Столбцы на графике" onClick={() => { change({ bars: true }) }}><ChartColumn size={17}/></button>
      </div>
    </div></div>
    <div className="ps-legend"><span>{current.label}</span>
      {previous && (comparable ? <span>{previous.label}</span> : <small>За прошлый период нет данных</small>)}
      {(from !== 0 || to !== slots.length - 1) && <button onClick={() => { setBounds(null) }}><RotateCcw size={14}/>Весь период</button>}
    </div>
    {empty ? <p className="ps-no-chart">{metric === 'ctr' ? 'CTR появится после первых показов на витрине.' : 'В этом интервале данных ещё нет.'}</p> :
      <CabinetTrend key={String(report.startAt) + metric} points={points} kind={bars ? 'bar' : 'line'}
        label={hourly ? 'Час статистики по предложениям' : 'День статистики по предложениям'}
        percent={metric === 'ctr'} shaded series={comparable ? [...series, comparison] : series}/>}
    {slots.length > 1 && <TimeScale current={current} values={values} setBounds={setBounds}/>}
    <p className="ps-note"><Info size={15}/><span>{since > current.start && since <= current.end && <>Сбор данных с {localDate.format(since)} МСК. </>}{metric === 'ctr' && current.totals.marketShows > 0 ? ctrNote(current.totals) : metrics[metric][2]}{comparable && previous.start < since && ' За прошлый период есть только часть данных.'}</span></p>
  </section>
}

const segments = [
  ['reveals', 'Открыли промокод', 'var(--ps-blue)'],
  ['sites', 'Перешли на сайт', 'var(--ps-teal)'],
  ['routes', 'Открыли маршрут', 'var(--ps-violet)'],
] as const
export function Actions({ current, select }: { current: Summary; select: (key: Metric) => void }) {
  const { totals } = current
  const total = totals.reveals + totals.sites + totals.routes
  const parts = segments.map(([key, title, color], index) => ({
    key, title, color, count: totals[key], ratio: total ? totals[key] / total * 100 : 0,
    start: total ? segments.slice(0, index).reduce((sum, [k]) => sum + totals[k], 0) / total * 100 : 0,
  }))
  return <section className="crm-card ps-actions" aria-label="Действия клиентов">
    <h2>Что сделали клиенты</h2>
    <button className="ps-ring" aria-label="Все действия на графике" onClick={() => { select('actions') }}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="52" stroke="var(--crm-bg)"/>
        {parts.map(({ key, ratio, color, start }) => ratio > 0 && <circle key={key} cx="60" cy="60" r="52"
          stroke={color} pathLength={100} strokeDasharray={String(ratio === 100 ? ratio : ratio * .992) + ' 100'}
          strokeDashoffset={-start} transform="rotate(-90 60 60)"/>)}
      </svg>
      <strong>{number.format(total)}</strong><small>всего действий</small>
    </button>
    <div>{parts.map(({ key, title, color, count, ratio }) =>
      <button key={key} className="ps-action" onClick={() => { select(key) }}>
        <i style={{ backgroundColor: color }}/><span>{title}</span><strong>{number.format(count)}</strong>
        <small>{total ? number.format(Math.round(ratio * 10) / 10) + '%' : '—'}</small>
      </button>)}</div>
    <p className="ps-note">Открытие кода не подтверждает покупку. Один клиент может совершить несколько действий.</p>
  </section>
}
