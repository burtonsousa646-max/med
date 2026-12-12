import { useEffect, useId, useRef, useState } from 'react'
import { Paperclip } from 'lucide-react'
import { contractFileLimit, type ContractAttachment } from '../../shared/campaign-contract'
import { extractRequisites } from '../../shared/extract-requisites'
import type { ContractInput } from '../../shared/partner-campaign-draft'
import { errorMessage, mvpRequest, useMvpSession } from './MvpSession'
import { partnerDemo } from './mvp-demo'

type Source = NonNullable<ContractInput['fileSource']>
type Details = ReturnType<typeof extractRequisites>
export type PendingPhoto = { photo?: ContractAttachment; setPhoto: (photo?: ContractAttachment) => void }
type Props = {
  pendingPhoto: PendingPhoto
  name?: string
  disabled?: boolean
  onReading: (busy: boolean) => void
  onImport: (details: Details, source: Source, annex?: ContractAttachment, signal?: AbortSignal) => void | Promise<void>
  onRemove: () => void
  onAttach: (annex: ContractAttachment) => void
}

const accept = '.png,.jpg,.jpeg,.pdf,.docx,.doc,.xlsx,.xls'
const types = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg' } as const
export function asAttachment(file: File, type: ContractAttachment['type']): Promise<ContractAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const base64 = typeof reader.result === 'string' && reader.result.split(',')[1]
      if (!base64) reject(new Error('Не удалось прочитать файл. Выберите его ещё раз.'))
      else resolve({ name: file.name, type, base64 })
    }
    reader.onerror = () => { reject(new Error('Не удалось прочитать файл. Выберите его ещё раз.')); }
    reader.readAsDataURL(file)
  })
}

export function RequisitesFile({name, disabled, onReading, onImport, onRemove, onAttach, pendingPhoto}: Props) {
  const session = useMvpSession()
  const feedbackId = useId()
  const [error, setError] = useState(''), [message, setMessage] = useState('')
  const [reading, setReading] = useState(false)
  const {photo, setPhoto} = pendingPhoto
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => {
    if (active.current) { active.current.abort(); onReading(false) }
  }, [onReading])

  async function select(file: File) {
    if (active.current || disabled) return
    setMessage('')
    const extension = file.name.split('.').at(-1)?.toLowerCase() ?? ''
    if (!accept.split(',').includes('.' + extension)) { setError('Выберите PDF, PNG, JPG, Word или Excel.'); return; }
    if (!file.size) { setError('Файл пуст. Выберите другой.'); return; }
    if (file.size > contractFileLimit) { setError('Файл больше 3 МБ. Уменьшите его или выберите другой.'); return; }
    if (file.name.length > 200) { setError('Сократите название файла до 200 символов.'); return; }
    const ctrl = new AbortController()
    active.current = ctrl
    setError(''); setReading(true); onReading(true)
    try {
      let details: Details, annex: ContractAttachment | undefined, image: ContractAttachment | undefined
      let pdfNotice = ''
      if (extension === 'pdf') {
        if (await file.slice(0,5).text() !== '%PDF-') throw new Error('Файл не удалось открыть как PDF.')
        annex = await asAttachment(file, types.pdf)
        ctrl.signal.throwIfAborted()
        details = {inn:'', details:{}}
        if (partnerDemo) pdfNotice = 'PDF приложен. В демо реквизиты можно загрузить из изображения, Word или Excel.'
        else {
          details = await mvpRequest<Details>('/contracts/read-file', annex, session.email, ctrl.signal)
        }
      } else if (extension === 'png' || extension === 'jpg' || extension === 'jpeg') {
        const header = new Uint8Array(await file.slice(0,8).arrayBuffer())
        const isPng = [137,80,78,71,13,10,26,10].every((byte,i)=>header[i]===byte)
        if (extension==='png' ? !isPng : !(header[0]===255 && header[1]===216 && header[2]===255)) throw new Error('Выберите изображение в формате PNG или JPG.')
        const {recognizeContractImage} = await import('../contract-ocr')
        details = extractRequisites(await recognizeContractImage(file, ctrl.signal))
        image = await asAttachment(file, isPng ? types.png : types.jpg)
      } else {
        const {readContractOffice} = await import('../contract-office')
        details = extractRequisites(await readContractOffice(file, ctrl.signal))
      }
      ctrl.signal.throwIfAborted()
      const imported=onImport(details, {name:file.name, inn:details.inn}, annex, ctrl.signal)
      setPhoto(image)
      await imported
      if (pdfNotice) setMessage(pdfNotice)
      else if (details.inn && !details.details.legalName) setMessage('Укажите название компании.')
    } catch (e) {
      if (!ctrl.signal.aborted) setError(errorMessage(e))
    } finally {
      if (!ctrl.signal.aborted) { active.current = null; setReading(false); onReading(false) }
    }
  }

  return <div className="mvp-requisites-file">
    <label className="bl-btn bl-btn--s mvp-file">
      <Paperclip size={15} aria-hidden="true"/>{name ? 'Заменить файл' : 'Выбрать файл'}
      <input type="file" accept={accept} aria-invalid={!!error} aria-describedby={feedbackId} disabled={disabled || reading}
        onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void select(file) }}/>
    </label>
    {reading && <span role="status">Читаем реквизиты…</span>}
    {name && <><span>{name}</span><button type="button" className="bl-btn bl-btn--ghost" disabled={disabled || reading}
      onClick={() => { onRemove(); setPhoto(undefined); setError(''); setMessage('Файл удалён.') }}>Убрать файл</button></>}
    {photo && photo.name === name && <button type="button" className="bl-btn bl-btn--s" disabled={disabled || reading}
      onClick={() => { onAttach(photo); setPhoto(undefined); setMessage('Изображение приложено к договору.') }}>Приложить изображение к договору</button>}
    <small className="bl-caption">До 3 МБ · PNG, JPG, Word и Excel читаем на устройстве.
      {' '}{partnerDemo ? 'PDF приложим к договору.' : 'PDF отправим на сервер и приложим к договору.'}</small>
    <span id={feedbackId} role={error ? 'alert' : 'status'} className={error ? 'bl-error' : undefined}>{error || message}</span>
  </div>
}
