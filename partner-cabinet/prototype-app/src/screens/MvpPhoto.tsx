import { useEffect, useId, useRef, useState } from 'react'
import { ImagePlus, LoaderCircle, Sparkles, X } from 'lucide-react'
import { analytics } from '../analytics'
import { isControlCharacter } from '../../shared/json-data'
import { OfferImageUnavailable, requestOfferImage } from '../api'
import { matchesRasterType, offerAssetError } from '../../shared/offer-assets'
import type { OfferImageInput } from '../../shared/offer-image'
import { maxImageSource, type PromoPhoto } from '../../shared/mvp-promo'
import { demoCreativeImage, hasLocalPhoto, partnerDemo } from './mvp-demo'

// Keep both the working draft and its submitted snapshot within the tab's storage quota.
export async function preparePhoto(file: File, kind:'photo'|'logo'='photo', siteIcon=false): Promise<PromoPhoto> {
  const error = offerAssetError(kind, file.type, file.size)
  if (error) throw new Error(error)
  if (!matchesRasterType(file.type,new Uint8Array(await file.slice(0,64).arrayBuffer())))
    throw new Error('Формат файла не совпадает с содержимым. Выберите другое изображение.')
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    try { await image.decode() } catch { throw new Error('Не удалось открыть файл. Выберите другое изображение.') }
    const dimensions = siteIcon && image.naturalWidth>=16 && image.naturalHeight>=16 && image.naturalWidth*image.naturalHeight<=40_000_000
      ? '' : offerAssetError(kind, file.type, file.size, image.naturalWidth, image.naturalHeight)
    if (dimensions) throw new Error(dimensions)
    const canvas = document.createElement('canvas')
    for (const limit of kind==='logo'?[256,128,64]:[960,600,360]) {
      const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight))
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      const context = canvas.getContext('2d')
      if (!context) break
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const src = canvas.toDataURL('image/webp', .86)
      if (/^data:image\/(webp|png);base64,/.test(src) && src.length <= maxImageSource[kind]) {
        const name=Array.from(file.name).filter(c=>!isControlCharacter(c)).join('').trim().slice(0,255)
        return {name:name || (kind==='logo'?'Логотип':'Фото'),src}
      }
    }
    throw new Error('Не удалось подготовить фото. Выберите другой файл.')
  } finally { URL.revokeObjectURL(url) }
}
export function MvpPhoto({ photo, busy, onBusy, onChange, kind='photo', creative, initialError='' }: {
  photo?: PromoPhoto; busy: boolean; onBusy: (busy: boolean) => void; onChange: (photo?: PromoPhoto) => void; kind?:'photo'|'logo'
  initialError?:string
  creative?: {account:string; brief:Omit<OfferImageInput,'variant'> | null}
}) {
  const id = useId()
  const [error, setError] = useState(initialError)
  const [uploading,setUploading] = useState(false)
  const generator=useRef<HTMLButtonElement>(null)
  const inputRef=useRef<HTMLInputElement>(null)
  const [message,setMessage] = useState('')
  const [generating,setGenerating] = useState(false)
  const [removed,setRemoved] = useState<PromoPhoto>()
  const request = useRef<AbortController | null>(null)
  const [offerLocalPhoto,setOfferLocalPhoto] = useState(false)
  useEffect(()=>()=>{request.current?.abort();request.current=null},[])

  async function generate(fromCollection=false) {
    if(busy || request.current || !creative?.brief)return
    const controller = new AbortController()
    request.current = controller
    setError(''); setMessage(''); setOfferLocalPhoto(false); setGenerating(true); onBusy(true)
    const variant = ((photo?.variant ?? -1) + 1) % 1_000_000
    const input = {...creative.brief, variant}
    try {
      const {file,demo} = partnerDemo || fromCollection ? await demoCreativeImage(input,controller.signal)
        : await requestOfferImage(input,null,controller.signal,creative.account)
      controller.signal.throwIfAborted()
      const prepared = await preparePhoto(file)
      if(controller.signal.aborted)return
      const extension=prepared.src.startsWith('data:image/webp;') ? 'webp' : 'png'
      onChange({...prepared,name:'креатив-'+String(variant+1)+'.'+extension,variant}); setRemoved(undefined)
      setMessage(demo ? 'Готов демо-вариант из коллекции.' : 'Фото готово.')
    } catch (e) {
      if(!controller.signal.aborted) {
        const timedOut=e instanceof DOMException && e.name==='TimeoutError'
        setOfferLocalPhoto(!partnerDemo && !fromCollection && (timedOut || e instanceof OfferImageUnavailable))
        if(timedOut)setError('Сервис не ответил вовремя. Попробуйте ещё раз или загрузите своё фото.')
        else if(e instanceof TypeError)setError('Нет связи с сервисом. Проверьте интернет и повторите попытку.')
        else setError(e instanceof Error && e.name==='Error' ? e.message : 'Не удалось получить фото. Попробуйте ещё раз или выберите файл.')
      }
    } finally {
      if(request.current===controller){request.current=null; setGenerating(false); onBusy(false)}
    }
  }
  function cancel() {
    request.current?.abort(); request.current=null
    setGenerating(false); onBusy(false); setMessage('Генерация отменена.')
    requestAnimationFrame(()=>generator.current?.focus())
  }
  async function upload(file: File) {
    if(busy || uploading || request.current)return
    setError(''); setMessage(''); setOfferLocalPhoto(false); setUploading(true); onBusy(true)
    try { onChange(await preparePhoto(file,kind)); setRemoved(undefined); analytics.event('mvp_upload_result', {result:'success'}) }
    catch (e) { analytics.event('mvp_upload_result',{result:'error'}); setError(e instanceof Error && e.name==='Error' ? e.message : 'Не удалось загрузить файл. Выберите другое изображение.') }
    finally { setUploading(false); onBusy(false) }
  }
  const fileLabel=kind==='logo' ? (photo?'Заменить логотип':'Загрузить логотип') : (photo?'Заменить фото':'Загрузить фото')
  const fileInput=<input ref={inputRef} aria-label={fileLabel} type="file" accept="image/png,image/jpeg,image/webp,image/avif" disabled={busy} aria-describedby={error?id+"-error":id} onChange={e => {
    const file = e.target.files?.[0]; e.target.value = ''; if (file) void upload(file)
  }}/>
  const isLogo=kind==='logo'
  function remove() {
    setError('')
    if (!isLogo) { setMessage('Фото убрано.'); setRemoved(photo) }
    onChange()
    requestAnimationFrame(()=>inputRef.current?.focus())
  }
  const picker=<div className={isLogo?'mvp-image-picker mvp-logo':'mvp-image-picker'}>
    <label className="mvp-file" data-disabled={busy} title={fileLabel}>
      {photo ? <img src={photo.src} alt={isLogo?'Логотип партнёра':'Текущее изображение оффера'} width={isLogo?52:66} height={isLogo?52:66}/>
        : <><ImagePlus size={20} aria-hidden="true"/><span aria-hidden="true">{isLogo?'Логотип':'Фото'}</span></>}
      {fileInput}
    </label>
    {photo && <button type="button" aria-label={isLogo?'Убрать логотип':'Убрать фото'} title={isLogo?'Убрать логотип':'Убрать фото'}
      disabled={busy} onClick={remove}><X size={14} aria-hidden="true"/></button>}
  </div>
  if(isLogo)return <>
    {picker}
    <small id={error?id+"-error":id} role={error?"alert":"status"} className={error?'bl-caption bl-error':'mvp-sr-only'}>{error || 'PNG, JPG, WebP или AVIF. От 128 × 128 px, до 5 МБ.'}</small>
  </>
  const status=generating ? 'Создаём фото…' : uploading ? 'Загружаем фото…' : message || photo?.name
  return <div className="mvp-upload mvp-upload__row">
      {picker}
      <div className="mvp-upload__body">
        <div className="mvp-upload__actions">
          {creative && <button ref={generator} type="button" className="bl-btn bl-btn--s" disabled={busy || !creative.brief}
            onClick={()=>void generate()}>
            {generating ? <LoaderCircle className="mvp-upload__spinner" size={17} aria-hidden="true"/> : <Sparkles size={17} aria-hidden="true"/>}
            {generating?'Генерируем…':photo?.variant!==undefined?'Ещё вариант':'Сгенерировать'}
          </button>}
          {generating && <button className="bl-btn bl-btn--s" type="button" onClick={cancel}>Отменить</button>}
          {error && offerLocalPhoto && creative?.brief && hasLocalPhoto(creative.brief) &&
            <button type="button" className="bl-btn bl-btn--s" disabled={busy} onClick={()=>void generate(true)}>Взять фото из коллекции</button>}
        </div>
        <small id={id} className={photo || generating?'mvp-sr-only':'bl-caption'}>JPG, PNG, WebP или AVIF · от 600 × 400 px · до 5 МБ</small>
        {error && <span className="bl-caption bl-error" id={id+'-error'} role="alert">{error}</span>}
        <div className="mvp-upload__feedback">
          <span role="status" className={generating?'mvp-sr-only':'bl-caption'} aria-atomic="true">{!error && status}</span>
          {!photo && removed && !busy && <button type="button" className="mvp-requisite-link" onClick={()=>{
            onChange(removed); setRemoved(undefined); setError(''); setMessage('Фото восстановлено.')
            requestAnimationFrame(()=>inputRef.current?.focus())
          }}>Вернуть фото</button>}
        </div>
      </div>
  </div>
}
