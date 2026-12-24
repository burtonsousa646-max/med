import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, Upload } from 'lucide-react'
import { Navigate } from 'react-router'
import type { ContractOperator } from '../../shared/campaign-contract'
import { operatorFields, operatorFileLimit, parseContractOperator } from '../../shared/contract-operator'
import { partnerFields } from '../../shared/partner-details'
import type { components } from '../api.gen'
import { queryClient } from '../api'
import { AccountCabinet, CabinetDialog, CabinetFields } from './AccountCabinet'
import { errorMessage, LogoutButton, useMvpSession } from './MvpSession'
import { staffRequest } from './staff-request'

type Status = components['schemas']['ContractOperatorStatus']
const path = '/contract-operator'
const template = JSON.stringify(Object.fromEntries(operatorFields.map(key => [key, ''])), null, 2)
const dateTime = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Moscow' })

function currentSettings(status: Status) {
  switch (status.source) {
    case 'empty': return ['Реквизиты не загружены', 'В новых договорах остаются пустые строки для должности, ФИО и банковских реквизитов билайна.']
    case 'invalid': return ['Нужно загрузить реквизиты заново', 'Сохранённые данные повреждены. До замены файла партнёры не смогут сформировать новый договор.']
    case 'file': return ['Подключён файл на сервере', 'После загрузки в кабинете новые договоры будут использовать выбранные здесь реквизиты.']
    case 'upload': return ['Реквизиты действуют', 'Версия ' + String(status.version) + ' · Обновлено ' + dateTime.format(status.updatedAt ?? 0) + ' МСК']
  }
}

export default function ContractOperatorSettings() {
  const { role, email } = useMvpSession()
  const key = ['contract-operator', email]
  const status = useQuery({ queryKey: key, enabled: role === 'admin', gcTime: 0, retry: false,
    queryFn: ({ signal }) => staffRequest<Status>(path, { signal }) })
  const input = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<{ operator: ContractOperator; version: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  if (role !== 'admin') return <Navigate to="/app/staff" replace/>

  async function choose(file: File) {
    if (!status.data || busy) return
    setSaved(false)
    setError('')
    if (!/\.json$/i.test(file.name)) { setError('Выберите файл с расширением .json.'); return }
    if (file.size > operatorFileLimit) { setError('Файл больше 8 КБ. Выберите файл меньшего размера.'); return }
    setBusy(true)
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      const result = parseContractOperator(JSON.parse(text))
      if ('error' in result) setError(result.error)
      else setPreview({ operator: result.operator, version: status.data.version })
    } catch {
      setError('Не удалось прочитать файл. Проверьте формат JSON и кодировку UTF-8.')
    } finally { setBusy(false) }
  }

  async function apply() {
    if (!preview || busy) return
    setBusy(true)
    setError('')
    try {
      const updated = await staffRequest<Status>(path, { body: preview })
      await queryClient.cancelQueries({ queryKey: key })
      queryClient.setQueryData(key, updated)
      setSaved(true)
    } catch (e) {
      setError(errorMessage(e))
      void status.refetch()
    } finally {
      setBusy(false)
      setPreview(null)
    }
  }

  const [title, description] = status.data ? currentSettings(status.data) : []
  return <AccountCabinet logout={<LogoutButton/>}>
    <div className="crm-page-heading">
      <div><h1>Реквизиты договора</h1>
        <p>Данные ПАО «ВымпелКом» для листа подписей и формы акта.</p>
      </div>
      <input hidden ref={input} type="file" accept=".json,application/json" aria-label="Файл реквизитов" onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) void choose(file)
      }}/>
      <button className="bl-btn bl-btn--primary crm-primary" type="button" disabled={busy || !status.data}
        onClick={() => input.current?.click()}><Upload size={18}/>{status.data?.source === 'upload' ? 'Заменить файл' : 'Выбрать файл'}</button>
    </div>
    {status.isPending && <p role="status">Проверяем настройки…</p>}
    {status.isError && <div className="crm-feedback" role="alert">{errorMessage(status.error)}
      <button className="bl-btn" onClick={() => void status.refetch()}>Повторить</button></div>}
    {error && <p className="crm-feedback" role="alert">{error}</p>}
    {saved && <p className="crm-feedback" role="status">Реквизиты сохранены. Они появятся в новых договорах.</p>}
    <div className="staff-case">
      {status.data && <section className="crm-card">
        <h2>{title}</h2>
        <p className="crm-muted">{description}</p>
        <p>Перед сохранением вы сможете проверить данные. Обновление коснётся только новых договоров.</p>
      </section>}
      <section className="crm-card">
        <h2>Как подготовить файл</h2>
        <p className="crm-muted">JSON до 8 КБ в кодировке UTF-8</p>
        <p>Укажите ФИО и должность подписанта, банк, БИК, расчётный и корреспондентский счета. Оставьте все значения в кавычках.</p>
        <a className="bl-btn" download="contract-operator.json" href={'data:application/json;charset=utf-8,' + encodeURIComponent(template)}>
          <Download size={18}/>Скачать шаблон</a>
      </section>
    </div>
    {preview && <CabinetDialog title="Проверьте реквизиты" variant="command" close={() => { if (!busy) setPreview(null) }}>
      <div className="staff-member-form">
        <CabinetFields rows={operatorFields.map(field => [partnerFields[field].label, preview.operator[field]])}/>
        <p className="crm-muted">Эти данные появятся во всех новых договорах с партнёрами.</p>
        <button className="bl-btn bl-btn--primary" disabled={busy} onClick={() => void apply()}>{busy ? 'Сохраняем…' : 'Применить реквизиты'}</button>
        <button className="bl-btn" disabled={busy} onClick={() => { setPreview(null) }}>Отмена</button>
      </div>
    </CabinetDialog>}
  </AccountCabinet>
}
