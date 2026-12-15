import { useId, useState } from 'react'
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, XAxis, YAxis, usePlotArea, useXAxisInverseDataSnapScale } from 'recharts'

type Point = { date: string; tickLabel?: string; current: number | null; previous?: number | null; priorDate?: string }
type Series = { key: 'current' | 'previous'; label: string; color: string; dashed?: boolean }
const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })
const axisNumber = new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 })
const tick = { fill: 'var(--crm-muted)', fontSize: 12 }

function PlotPicker({ onHover, onSelect, points, kind }: { points?: Point[]; kind: 'line' | 'bar'; onHover: (day: string | null) => void; onSelect: (day: string) => void }) {
  const plot = usePlotArea()
  const dateAt = useXAxisInverseDataSnapScale()
  if (!plot || !dateAt) return null

  const pick = (element: SVGRectElement, clientX: number) => {
    const bounds = element.getBoundingClientRect()
    const x = (clientX - bounds.left) * plot.width / bounds.width
    if (points) {
      // У линии крайние точки находятся на осях с отступом, у столбцов — в центре каждого интервала.
      const last = points.length - 1
      const index = kind === 'line' ? Math.round((x - 8) * last / Math.max(1, plot.width - 16)) : Math.floor(x * points.length / plot.width)
      return points[Math.max(0, Math.min(last, index))].date
    }
    const date = dateAt(plot.x + x)
    return typeof date === 'string' ? date : null
  }

  return <rect {...plot} className="crm-chart-picker" fill="transparent"
    onPointerMove={event => { if (event.pointerType === 'mouse') onHover(pick(event.currentTarget, event.clientX)) }}
    onPointerLeave={() => { onHover(null); }}
    onClick={event => { const date = pick(event.currentTarget, event.clientX); if (date !== null) onSelect(date) }}/>
}

export function CabinetTrend({ points, series, kind, label, percent = false, shaded = false }: {
  points: Point[]
  series: Series[]
  kind: 'bar' | 'line'
  label: string
  percent?: boolean
  shaded?: boolean
}) {
  const gradient = useId()
  const [selected, setSelected] = useState<string | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const last = points.length - 1
  const selectedIndex = points.findIndex(point => point.date === (hovered ?? selected))
  const index = selectedIndex < 0 ? last : selectedIndex
  const point = points.at(index)
  if (!point) return null

  const tickLabels = new Map(points.map(item => [item.date, item.tickLabel ?? item.date]))
  const Chart = kind === 'line' ? ComposedChart : BarChart
  const date = (item: Point, key: Series['key']) => key === 'previous' && item.priorDate ? item.priorDate : item.date
  const display = (key: Series['key']) => {
    const value = point[key]
    return value === null || value === undefined ? '—' : number.format(value) + (percent ? '%' : '')
  }
  const valueText = series.map(({ key, label: name }) => `${date(point, key)}, ${name.toLowerCase()} — ${display(key)}`).join('. ')

  return <div className="crm-trend-data">
    <div className="crm-chart" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <Chart data={points} margin={{ left: 0, right: shaded ? 20 : 10, top: 12, bottom: 4 }} accessibilityLayer={false}>
          {shaded && kind === 'line' && <defs>
            <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={series[0].color} stopOpacity={0.22}/>
              <stop offset="100%" stopColor={series[0].color} stopOpacity={0.02}/>
            </linearGradient>
          </defs>}
          <CartesianGrid vertical={false} stroke="var(--crm-edge)" strokeDasharray="3 5"/>
          <XAxis dataKey="date" tickLine={false} axisLine={false} minTickGap={20} tickMargin={8} tick={tick} tickFormatter={(value: unknown) => typeof value === 'string' ? tickLabels.get(value) ?? value : ''}
            padding={kind === 'line' ? { left: 8, right: 8 } : undefined}/>
          <YAxis domain={[0, (max: number) => Math.max(1, max)]} tickCount={4} allowDecimals={percent}
            tickLine={false} axisLine={false} width={40} tick={tick} tickFormatter={(value: unknown) => typeof value === 'number' ? axisNumber.format(value) + (percent ? '%' : '') : ''}/>
          <ReferenceLine x={point.date} stroke="var(--crm-muted)" strokeDasharray="3 4"/>
          {shaded && kind === 'line' && <Area dataKey="current" stroke="none" fill={'url(#' + gradient + ')'} isAnimationActive={false}/>}
          {series.map(({ key, color, dashed }) => kind === 'line' ?
            <Line key={key} dataKey={key} stroke={color} strokeWidth={shaded && dashed ? 2 : 2.5} strokeDasharray={dashed ? '5 4' : undefined}
              dot={shaded && (points.length <= 10 || points.some(item => item[key] === null)) ? { fill: 'var(--crm-paper)', r: dashed ? 2.5 : 3.5, strokeWidth: 2, strokeDasharray: 'none' } : points.length === 1} isAnimationActive={false}/> :
            <Bar key={key} dataKey={key} fill={color} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}/>)}
          {shaded && kind === 'line' && series.map(({ key, color }) => {
            const value = point[key]
            return typeof value === 'number' && <ReferenceDot key={key} x={point.date} y={value} r={4}
              fill={color} stroke="var(--crm-paper)" strokeWidth={2}/>
          })}
          {last > 0 && <PlotPicker points={shaded ? points : undefined} kind={kind} onHover={setHovered} onSelect={date => { setHovered(null); setSelected(date) }}/>}
        </Chart>
      </ResponsiveContainer>
    </div>
    {last > 0 && <input className="crm-chart-range" type="range" min={0} max={last} value={index}
      aria-label={label} aria-valuetext={valueText}
      onFocus={() => { setHovered(null); }}
      onChange={event => { setHovered(null); setSelected(points[Number(event.target.value)].date) }}/>}
    <dl className="crm-chart-tip">
      {series.map(({ key, color, dashed, label: name }) => <div key={key}>
        <dt><i aria-hidden="true" style={{ borderColor: color, borderStyle: dashed ? 'dashed' : 'solid' }}/><span>{name}<small>{date(point, key)}</small></span></dt>
        <dd>{display(key)}</dd>
      </div>)}
    </dl>
  </div>
}
