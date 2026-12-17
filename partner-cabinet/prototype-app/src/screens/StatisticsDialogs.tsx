import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react'
import { dayDate, dayMs } from '../../shared/cabinet-dashboard'
import { isoDay } from '../../shared/market-period'
import { CabinetDialog } from './AccountCabinet'
import { customReport, metricKeys, metrics, presets, spanLabel, type Metric, type SavedView, type Selection, type View } from './partner-statistics'

const monthLabel = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const fullDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeZone: 'UTC' })
function monthStart(day: number, offset = 0) {
  const d = dayDate(day)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1) / dayMs
}
type Close = { close: () => void }
export function PeriodDialog({ today, initial, apply, close }: Close & { today: number; initial: Selection; apply: (query: string) => void }) {
  const [month, setMonth] = useState(monthStart(initial[1]))
  const [[first, last], setRange] = useState(initial)
  const [choosingEnd, setChoosingEnd] = useState(false)
  const next = monthStart(month, 1)
  const gap = (dayDate(month).getUTCDay() + 6) % 7
  function select(day: number) {
    if (choosingEnd) setRange([Math.min(day, first), Math.max(day, first)])
    else setRange([day, day])
    setChoosingEnd(!choosingEnd)
  }
  return <CabinetDialog title="Свой период" variant="command" close={close}>
    <div className="ps-presets">{[0, 7, 14, 30, 90].map(days =>
      <button key={days} className="ps-btn" onClick={() => {
        const end = days ? today : today - 1
        setRange([end - Math.max(1, days) + 1, end])
        setMonth(monthStart(end))
        setChoosingEnd(false)
      }}>{days ? String(days) + ' дней' : 'Вчера'}</button>)}</div>
    <div className="ps-month">
      <button className="crm-icon" aria-label="Предыдущий месяц" onClick={() => { setMonth(monthStart(month, -1)) }}><ChevronLeft/></button>
      <strong aria-live="polite">{monthLabel.format(dayDate(month))}</strong>
      <button className="crm-icon" aria-label="Следующий месяц" disabled={next > today} onClick={() => { setMonth(next) }}><ChevronRight/></button>
    </div>
    <div className="ps-calendar">
      {['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d => <span key={d}>{d}</span>)}
      {Array.from({ length: next - month }, (_, index) => {
        const day = month + index
        return <button key={day} style={index === 0 ? { gridColumnStart: gap + 1 } : undefined}
          aria-label={fullDate.format(dayDate(day))} aria-pressed={day >= first && day <= last}
          data-edge={day === first || day === last} aria-current={day === today ? 'date' : undefined}
          disabled={day > today || (choosingEnd && Math.abs(day - first) >= 90)}
          onClick={() => { select(day) }}>{index + 1}</button>
      })}
    </div>
    <p className="crm-muted" aria-live="polite">{choosingEnd ? 'Выберите вторую дату или примените один день.' : 'Выберите один день или период до 90 дней. Время московское.'}</p>
    <div className="ps-footer"><strong>{spanLabel(first, last)}</strong>
      <button className="ps-btn ps-main" onClick={() => {
        apply('from=' + isoDay(first) + '&to=' + isoDay(last))
        close()
      }}>Применить</button></div>
  </CabinetDialog>
}

export function OptionsDialog({ columns, view, change, close }: Close & { columns: boolean; view: View; change: (v: Partial<View>) => void }) {
  const [list, setList] = useState(columns ? view.columns : view.cards)
  const [donut, setDonut] = useState(view.donut)
  const all = [...list, ...metricKeys.filter(key => !list.includes(key))]
  function move(key: Metric, offset: number) {
    const next = list.filter(item => item !== key)
    next.splice(list.indexOf(key) + offset, 0, key)
    setList(next)
  }
  return <CabinetDialog title={columns ? 'Столбцы таблицы' : 'Настроить сводку'} close={close}>
    <p className="crm-muted">{columns ? 'Выберите показатели и их порядок.' : 'Выберите до пяти показателей и задайте их порядок.'}</p>
    <div className="ps-options">{all.map((key, index) => {
      const active = list.includes(key)
      return <div key={key}><label><input type="checkbox" checked={active}
        disabled={active ? list.length === 1 : !columns && list.length === 5}
        onChange={() => { setList(active ? list.filter(item => item !== key) : [...list, key]) }}/>
        {metrics[key][0]}</label>
        {active && <>
          <button aria-label={metrics[key][0] + ' выше'} className="crm-icon" disabled={index === 0} onClick={() => { move(key, -1) }}><ArrowUp size={17}/></button>
          <button aria-label={metrics[key][0] + ' ниже'} className="crm-icon" disabled={index === list.length - 1} onClick={() => { move(key, 1) }}><ArrowDown size={17}/></button>
        </>}
      </div>
    })}
    {!columns && <label><input type="checkbox" checked={donut} onChange={event => { setDonut(event.target.checked) }}/>Диаграмма действий</label>}</div>
    <div className="ps-footer"><button className="ps-btn" onClick={close}>Отмена</button>
      <button className="ps-btn ps-main" onClick={() => {
        change(columns ? { columns: list } : { cards: list, metric: list.includes(view.metric) ? view.metric : list[0], donut })
        close()
      }}>Применить</button></div>
  </CabinetDialog>
}

export function SaveDialog({ views, save, remove, close }: Close & {
  views: SavedView[]; save: (name: string) => boolean; remove: (name: string) => boolean
}) {
  const [title, setTitle] = useState('')
  const [error, setError] = useState(false)
  const name = title.trim()
  const reserved = name === customReport || presets.some(item => item.label === name) || views.some(view => view.name === name)
  return <CabinetDialog title="Сохранить отчёт" variant="command" close={close}>
    <form className="ps-save" onSubmit={event => {
      event.preventDefault()
      if (name && !reserved) {
        if (save(name)) close()
        else setError(true)
      }
    }}>
      <label>Название отчёта<input data-dialog-focus required autoComplete="off" maxLength={45} value={title}
        placeholder="Например, акции декабря" onChange={event => { setTitle(event.target.value) }}/></label>
      <p className="crm-muted">Отчёт появится в разделе «Мои отчёты» в этом браузере. Сохраним период, фильтры, график и столбцы. Данные будут обновляться.</p>
      {reserved && <p role="alert">Такое название уже есть. Введите другое.</p>}
      {error && <p role="alert">Браузер не разрешил сохранить изменения. Проверьте настройки хранения данных.</p>}
      <div className="ps-footer"><button className="ps-btn" type="button" onClick={close}>Отмена</button>
        <button className="ps-btn ps-main" disabled={!name || reserved}>Сохранить</button></div>
    </form>
    {!!views.length && <div className="ps-options"><h3>Мои отчёты</h3>
      {views.map(item => <div key={item.name}><span>{item.name}</span>
        <button className="crm-icon" aria-label={'Удалить отчёт «' + item.name + '»'} onClick={() => { setError(!remove(item.name)) }}><Trash2 size={17}/></button>
      </div>)}</div>}
  </CabinetDialog>
}
