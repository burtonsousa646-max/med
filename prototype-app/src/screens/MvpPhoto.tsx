import { useEffect, useId, useRef, useState } from 'react'
import { ImagePlus, LoaderCircle, Sparkles } from 'lucide-react'
import { drawMobileFrame } from './mobile-creative'
import { analytics } from '../analytics'
import { requestOfferImage } from '../api'
import { offerAssetError } from '../../shared/offer-assets'
import type { OfferImageInput } from '../../shared/offer-image'
import type { PromoPhoto } from '../../shared/mvp-promo'
import { demoCreativeImage, partnerDemo } from './mvp-demo'

// Keep both the working draft and its submitted snapshot within the tab's storage quota.
export async function preparePhoto(file: File, kind:'photo'|'logo'='photo', siteIcon=false, mobile?:{demo:boolean}): Promise<PromoPhoto> {
  const error = offerAssetError(kind, file.type, file.size)
  if (error) throw new Error(error)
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
      canvas.height = mobile ? Math.round(canvas.width/1.5) : Math.max(1, Math.round(image.naturalHeight * scale))
      const context = canvas.getContext('2d')
      if (!context) break
      if(mobile)drawMobileFrame(context,image,mobile.demo)
      else context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const src = canvas.toDataURL('image/webp', .86)
      if (src.startsWith('data:image/') && src.length <= (kind==='logo'?80_000:550_000)) return { name: file.name.slice(0,255), src }
    }
    throw new Error('Не удалось подготовить фото. Выберите другой файл.')
  } finally { URL.revokeObjectURL(url) }
}
export function MvpPhoto({ photo, busy, onBusy, onChange, kind='photo', creative, previewSrc }: {
  photo?: PromoPhoto; busy: boolean; onBusy: (busy: boolean) => void; onChange: (photo?: PromoPhoto) => void | Promise<void>; kind?:'photo'|'logo'
  previewSrc?:string
  creative?: {account:string; brief:Omit<OfferImageInput,'variant'> | null}
}) {
  const id = useId()
  const [error, setError] = useState('')
  const [message,setMessage] = useState('')
  const [generating,setGenerating] = useState(false)
  const [previous,setPrevious] = useState<PromoPhoto>()
  const [removed,setRemoved] = useState<PromoPhoto>()
  const request = useRef<AbortController | null>(null)
  useEffect(()=>()=>{request.current?.abort();request.current=null},[])

  async function generate() {
    if(busy || request.current || !creative?.brief)return
    const controller = new AbortController()
    request.current = controller
    setError(''); setMessage(''); setGenerating(true); onBusy(true)
    const variant = ((photo?.variant ?? -1) + 1) % 1_000_000
    const input = {...creative.brief, variant}
    try {
      const {file,demo} = partnerDemo ? await demoCreativeImage(input,controller.signal)
        : await requestOfferImage(input,null,controller.signal,creative.account)
      controller.signal.throwIfAborted()
      const prepared = await preparePhoto(file,'photo',false,{demo})
      if(controller.signal.aborted)return
      const extension=prepared.src.startsWith('data:image/webp;') ? 'webp' : 'png'
      setPrevious(photo)
      onChange({...prepared,mobileCreative:true,name:'креатив-'+(variant+1)+'.'+extension,variant}); setRemoved(undefined)
      setMessage(demo ? 'Готов демо-вариант из коллекции.' : 'Изображение готово.')
    } catch (e) {
      if(!controller.signal.aborted) {
        const detail=e instanceof Error && e.name==='Error' ? e.message : 'Не удалось создать изображение. Попробуйте ещё раз.'
        setError(detail)
      }
    } finally {
      if(request.current===controller){request.current=null; setGenerating(false); onBusy(false)}
    }
  }
  function cancel() {
    request.current?.abort(); request.current=null
    setGenerating(false); onBusy(false); setMessage('Генерация отменена.')
  }
  async function upload(file: File) {
    if(busy)return
    setError(''); setMessage(''); onBusy(true)
    try { await onChange(await preparePhoto(file,kind)); setPrevious(undefined); setRemoved(undefined); analytics.event('mvp_upload_result', {result:'success'}) }
    catch (e) { analytics.event('mvp_upload_result',{result:'error'}); setError(e instanceof Error ? e.message : 'Не удалось загрузить фото') }
    finally { onBusy(false) }
  }
  const noBrief=creative && !creative.brief
  return <div className="mvp-upload">
    {creative && photo && <img className="mvp-upload__preview" src={previewSrc || photo.src} alt="Текущее изображение оффера" width="96" height="72"/>}
    <div className="bl-row mvp-upload__actions">
      {creative && <button type="button" className={'bl-btn'+(photo?'':' bl-btn--primary')} disabled={busy || !creative.brief}
        aria-describedby={id+'-brief'} onClick={()=>void generate()}>
        {generating ? <LoaderCircle className="mvp-upload__spinner" size={18} aria-hidden="true"/> : <Sparkles size={18} aria-hidden="true"/>}
        {generating?'Генерируем…':photo?'Сгенерировать ещё':'Сгенерировать'}
      </button>}
      {generating && <button className="bl-btn bl-btn--ghost" type="button" onClick={cancel}>Отменить</button>}
      <label className="bl-btn mvp-file" data-disabled={busy}><ImagePlus size={18} aria-hidden="true"/>{kind==='logo' ? (photo?'Заменить логотип':'Загрузить логотип') : busy && !generating ? 'Готовим фото…' : photo ? 'Заменить фото' : 'Загрузить своё фото'}
        <input type="file" accept="image/png,image/jpeg,image/webp,image/avif" disabled={busy} aria-describedby={id} onChange={e => {
          const file = e.target.files?.[0]; e.target.value = ''; if (file) void upload(file)
        }}/>
      </label>
      {photo && <button type="button" className="bl-btn bl-btn--ghost" disabled={busy} onClick={() => {
        setError(''); setMessage(creative?'Фото убрано.':''); if(creative)setRemoved(photo); onChange()
      }}>{kind==='logo'?'Убрать логотип':'Убрать фото'}</button>}
      {creative && photo && previous && <button type="button" className="bl-btn bl-btn--ghost" disabled={busy} onClick={()=>{
        onChange(previous); setPrevious(undefined); setError(''); setMessage('Предыдущий вариант восстановлен.')
      }}>Вернуть предыдущий вариант</button>}
      {!photo && removed && <button type="button" className="bl-btn bl-btn--ghost" disabled={busy} onClick={()=>{
        onChange(removed); setRemoved(undefined); setError(''); setMessage('Фото восстановлено.')
      }}>Вернуть фото</button>}
    </div>
    {creative && <small id={id+'-brief'} className="bl-caption">{noBrief
      ? 'Для генерации опишите деятельность компании или укажите условие для клиента.'
      : 'Для генерации используем описание компании и условия оффера.'}</small>}
    <small id={id} className="bl-caption">PNG, JPG, WebP или AVIF. От {kind==='logo'?'128 × 128':'600 × 400'} px, до 5 МБ.</small>
    <span className={error ? 'bl-caption bl-error' : 'bl-caption'} role="status" aria-atomic="true">{error || (generating?'Создаём изображение для витрины…':message || photo?.name)}</span>
  </div>
}
