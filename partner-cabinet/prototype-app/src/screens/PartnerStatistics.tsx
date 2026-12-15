import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Bookmark, CalendarDays, Download, ListFilter, PanelsTopLeft, Settings2, SlidersHorizontal, Store } from 'lucide-react'
import { moscowDay, type MarketResponseReport } from '../../shared/cabinet-dashboard'
import { isoDay, marketPeriod } from '../../shared/market-period'
import { analytics } from '../analytics'
import { Select } from '../ui'
import { PartnerCabinet } from './Mvp'
import { draftUrl, usePartnerDrafts } from './PartnerDraft'
import { mvpRequest, useMvpSession } from './MvpSession'
import { Actions, Metrics, Trend } from './StatisticsCharts'
import { OptionsDialog, PeriodDialog, SaveDialog } from './StatisticsDialogs'
import { aggregate, cell, customReport, exportCsv, localDate, metrics, overview, presets, readViews, savedId,
  spanLabel, timeLabel, titleOf, trackingSince, valueOf, type Metric, type SavedView, type Selection, type Summary, type View } from './partner-statistics'
import './partner-statistics.css'

function FirstCampaign() {
  const {drafts,rows}=usePartnerDrafts()
  const draft=rows.at(0)
  return <section className="crm-card crm-empty"><h2>Статистика появится после публикации</h2>
    <p>Здесь вы увидите, сколько раз клиенты открыли предложение и какие действия выбрали.</p>
    {drafts.isPending ? <p role="status">Проверяем черновики…</p> : drafts.isError ? <Link className="bl-btn" to="/app/campaigns">Перейти к кампаниям</Link> :
      <Link className="bl-btn bl-btn--primary" to={draft?draftUrl(draft.id):'/app/campaigns/new'}>{draft?'Продолжить черновик':'Создать кампанию'}</Link>}
  </section>
}

function Campaigns({ report, current, view, configure }: {
  report: MarketResponseReport; current: Summary; view: View; configure: () => void
}) {
  const [sort, setSort] = useState<{ key: Metric; ascending: boolean }>({ key: 'opens', ascending: false })
  const columns = view.columns.filter(key => key !== 'routes' || current.rows.some(row => !row.online || row.routes))
  if (!columns.length) columns.push('routes')
  const key = columns.includes(sort.key) ? sort.key : columns[0]
  const rows = [...current.rows].sort((a, b) => {
    const av = valueOf(key, a), bv = valueOf(key, b)
    return ((av ?? -1) - (bv ?? -1)) * (sort.ascending ? 1 : -1)
  })
  return <section className="crm-card stats-responses" aria-label="По кампаниям">
    <div className="ps-head"><h2>По кампаниям <small>{rows.length}</small></h2>
      <div className="ps-tools"><button className="ps-btn" onClick={configure}><Settings2 size={17}/>Столбцы</button>
        <button className="ps-btn" onClick={() => { exportCsv(rows, columns, isoDay(moscowDay(current.start)), report, current.end) }}><Download size={17}/>CSV</button></div>
    </div>
    <div className="crm-table-scroll" tabIndex={0} aria-label="Показатели по кампаниям">
      <table className="crm-table"><thead><tr><th scope="col">Предложение</th>
        {columns.map(col => <th scope="col" key={col} aria-sort={col !== key ? 'none' : sort.ascending ? 'ascending' : 'descending'}>
          <button onClick={() => { setSort({ key: col, ascending: col === key && !sort.ascending }) }}>
            {metrics[col][0]}{key === col && (sort.ascending ? <ArrowUp size={14}/> : <ArrowDown size={14}/>)}
          </button></th>)}
      </tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}><th scope="row">
        <Link to={'/app/campaigns/' + encodeURIComponent(row.id)}>{titleOf(row)}</Link>
        {row.title && row.code && <small>{row.code}</small>}</th>
        {columns.map(col => <td key={col}>{current.end < trackingSince(report, col) ? '—' : cell(row, col)}</td>)}</tr>)}
      </tbody></table>
    </div>
  </section>
}

const quickPeriods = [
  { query: 'days=1', label: 'Сегодня', compare: 'Сравнить со вчерашним днём' },
  { query: 'days=7', label: '7 дней', compare: 'Сравнить с прошлыми 7 днями' },
  { query: 'days=30', label: '30 дней', compare: 'Сравнить с прошлыми 30 днями' },
]

type Panel = 'dates' | 'settings' | 'save' | 'columns'
function Dashboard({ email }: { email: string }) {
  const [params, setParams] = useSearchParams()
  const [panel, setPanel] = useState<Panel | null>(null)
  const [view, setView] = useState(overview)
  const [reportId, setReportId] = useState('overview')
  const [bounds, setBounds] = useState<Selection | null>(null)
  const storageKey = 'partner.statistics.v1/' + email
  const [saved, setSaved] = useState(() => readViews(storageKey))
  const period = params.has('days') || params.has('from') || params.has('to') ? params : new URLSearchParams('days=1')
  const dates = marketPeriod(period)?.current
  const query = dates && period.has('from') ? 'from=' + isoDay(moscowDay(dates.startAt)) + '&to=' + isoDay(moscowDay(dates.endAt))
    : 'days=' + (dates ? period.get('days') ?? '1' : '1')
  const request = query + (view.compare ? '&compare=1' : '')
  const result = useQuery({ queryKey: ['mvp-campaigns', email, 'market-responses', request],
    queryFn: ({ signal }) => mvpRequest<MarketResponseReport>('/statistics/responses?' + request, undefined, email, signal),
    retry: false, refetchInterval: 30_000 })
  const report = result.data
  const today = report?.today ?? moscowDay(Date.now())
  const start = moscowDay(report?.startAt ?? dates?.startAt ?? Date.now()), end = moscowDay(report?.endAt ?? dates?.endAt ?? Date.now())
  const quickPeriod = quickPeriods.find(item => item.query === query)
  const firstHour = report && start === end
    ? Math.max(0, Math.floor((Math.min(report.since, report.impressionSince, report.endAt) - report.startAt) / 3_600_000)) : 0
  const current = report && aggregate(report, view, bounds, firstHour)
  const previous = report?.comparison && aggregate(report.comparison, view, bounds, firstHour)
  const props = { previous, view, change }
  const close = () => { setPanel(null) }
  function change(values: Partial<View>) {
    setView(old => ({ ...old, ...values }))
    setReportId('')
  }
  function apply(query: string) {
    setBounds(null)
    setParams(new URLSearchParams(query), { replace: true })
  }
  function updateViews(list: SavedView[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(list))
      setSaved(list)
      return true
    } catch { return false }
  }
  const selectedView = saved.find(item => savedId(item.name) === reportId)
  const activeId = selectedView && selectedView.period !== query ? '' : reportId
  const offers = current?.offers ?? []
  const titleCounts = new Map<string, number>()
  for (const offer of offers) {
    const title = titleOf(offer)
    titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1)
  }
  return <div className="partner-stats">
    <div className="crm-page-heading ps-heading">
      <div className="ps-title"><h1>Статистика</h1>
        <Select aria-label="Выбрать отчёт" leadingIcon={<PanelsTopLeft size={17}/>} value={activeId} onChange={event => {
          const id = event.target.value
          const stored = saved.find(item => savedId(item.name) === id)
          const settings = stored?.settings ?? presets.find(item => item.id === id)?.settings
          if (!settings) return
          setReportId(id)
          setView(settings)
          apply(stored?.period ?? query)
        }}>
          {!activeId && <option value="" disabled>{customReport}</option>}
          <optgroup label="Готовые отчёты">
            {presets.map(item => <option key={item.id} value={item.id} data-hint={item.hint}>{item.label}</option>)}
          </optgroup>
          {saved.length > 0 && <optgroup label="Мои отчёты">
            {saved.map(item => <option key={item.name} value={savedId(item.name)}>{item.name}</option>)}
          </optgroup>}
        </Select>
      </div>
      <div className="ps-tools">
        <button className="ps-btn" onClick={() => { setPanel('settings') }}><SlidersHorizontal size={17}/>Настроить</button>
        <button className="ps-btn ps-main" onClick={() => { setPanel('save') }}><Bookmark size={17}/>Сохранить отчёт</button>
      </div>
    </div>
    <div className="ps-filterbar">
      <div className="ps-period" role="group" aria-label="Период отчёта">
        {quickPeriods.map(item => <button key={item.query} aria-pressed={quickPeriod === item}
          onClick={() => { apply(item.query) }}>{item.label}</button>)}
        <button aria-pressed={!quickPeriod} aria-label="Свой период" aria-haspopup="dialog" onClick={() => { setPanel('dates') }}>
          <CalendarDays size={16}/>{quickPeriod ? 'Свой период' : spanLabel(start, end)}
        </button>
      </div>
      <div className="ps-filters">
        <Select leadingIcon={<Store size={17}/>} aria-label="Канал" value={view.channel}
          onChange={event => { change({ channel: event.target.value, campaign: '' }) }}>
          <option value="">Все каналы</option><option value="online">Онлайн</option><option value="places">Точки продаж</option>
        </Select>
        <Select leadingIcon={<ListFilter size={17}/>} aria-label="Кампания" value={view.campaign}
          onChange={event => { change({ campaign: event.target.value }) }}>
          <option value="">Все кампании</option>
          {view.campaign && !offers.some(row => row.id === view.campaign) && <option value={view.campaign}>Выбранная кампания</option>}
          {offers.map(row => {
            const title = titleOf(row)
            const duplicate = (titleCounts.get(title) ?? 0) > 1
            return <option key={row.id} value={row.id}>{duplicate && row.code && row.code !== title ? title + ' · ' + row.code : title}</option>
          })}
        </Select>
      </div>
      <button className="ps-compare" role="switch" aria-checked={view.compare} onClick={() => { change({ compare: !view.compare }) }}>
        <i/>{quickPeriod?.compare ?? 'Сравнить с прошлым периодом'}
      </button>
    </div>
    {result.isPending ? <p className="crm-card" role="status">Загружаем статистику…</p> :
      result.isError || !report || !current ? <div className="crm-card crm-feedback" role="alert">Не удалось загрузить статистику.
        <button className="ps-btn" onClick={() => void result.refetch()}>Повторить</button></div> :
      !report.hasCampaigns ? <FirstCampaign/> :
      !current.rows.length || report.endAt < Math.min(report.since, report.impressionSince) ? <section className="crm-card crm-empty">
        <h2>За этот период нет размещений с данными</h2>
        <p>Выберите другой период или проверьте, опубликована ли кампания.</p>
        {bounds && <button className="ps-btn" onClick={() => { setBounds(null) }}>Весь период</button>}
        {(view.channel || view.campaign) && <button className="ps-btn" onClick={() => { change({ channel: '', campaign: '' }) }}>Сбросить фильтры</button>}
        <Link className="bl-btn" to="/app/campaigns">Мои кампании</Link></section> :
      <>
        <Metrics {...props} report={report} current={current}/>
        <div className="ps-grid">
          <Trend {...props} report={report} current={current} setBounds={setBounds}/>
          {view.donut && current.end >= report.since && <Actions current={current} select={metric => { change({ metric }) }}/>}
        </div>
        <Campaigns current={current} report={report} view={view} configure={() => { setPanel('columns') }}/>
        <div className="ps-meta">
          <span>{end === today ? 'Данные на ' + timeLabel(report.endAt) : 'Данные за ' + spanLabel(start, end)} МСК</span>
          {report.since > report.startAt && <span>Просмотры и действия учитываем с {localDate.format(report.since)} МСК</span>}
          {report.impressionSince > report.startAt && <span>Показы и CTR учитываем с {localDate.format(report.impressionSince)} МСК</span>}
        </div>
      </>}
    {panel === 'dates' && <PeriodDialog initial={[start, end]} today={today} apply={apply} close={close}/>}
    {(panel === 'columns' || panel === 'settings') && <OptionsDialog columns={panel === 'columns'} view={view} change={change} close={close}/>}
    {panel === 'save' && <SaveDialog views={saved} close={close} save={label => {
      if (!updateViews([...saved, { name: label, settings: view, period: query }])) return false
      setReportId(savedId(label))
      return true
    }} remove={label => {
      if (!updateViews(saved.filter(item => item.name !== label))) return false
      if (savedId(label) === reportId) setReportId('')
      return true
    }}/>}
  </div>
}

export default function PartnerStatistics() {
  const session = useMvpSession()
  useEffect(() => { analytics.view('/app/statistics') }, [])
  return <PartnerCabinet><Dashboard key={session.email} email={session.email}/></PartnerCabinet>
}
