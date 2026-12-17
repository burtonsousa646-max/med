import { analytics } from '../analytics'
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { ArrowLeft, Bookmark } from 'lucide-react'
import type { MarketOffer } from '../../shared/market'
import beegptLogo from '../../../design-system/assets/beegpt-logo.svg'
import { BenefitCard } from './BenefitCard'
import { partnerDemo } from './mvp-demo'
import './market-bookmarks.css'

const storagePrefix = 'market-bookmarks/' + (partnerDemo ? 'demo/' : 'main/')
const changed = 'market-bookmarks-change'
let savedIds: string[] = []
const memoryChanges = new Map<string, number | null>()

function readSaved() {
  const entries = new Map<string, number>()
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(storagePrefix)) entries.set(key.slice(storagePrefix.length),Number(localStorage.getItem(key)))
    }
  } catch { /* При недоступном хранилище выбор действует в открытой вкладке. */ }
  for (const [id,at] of memoryChanges) {
    if (at === null) entries.delete(id)
    else entries.set(id,at)
  }
  const ids = [...entries].sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([id]) => id)
  if (savedIds.length !== ids.length || ids.some((id,index) => savedIds[index] !== id)) savedIds = ids
  return savedIds
}

function subscribeToSaved(notify: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === null || event.key.startsWith(storagePrefix)) notify()
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener(changed, notify)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener(changed, notify)
  }
}

function toggleSaved(id: string, cabinetPreview: boolean) {
  const remove = readSaved().includes(id)
  const at = Date.now()
  try {
    if (remove) localStorage.removeItem(storagePrefix + id)
    else localStorage.setItem(storagePrefix + id, String(at))
    memoryChanges.delete(id)
  } catch { memoryChanges.set(id,remove ? null : at) }
  window.dispatchEvent(new Event(changed))
  if (!cabinetPreview) analytics.event('market_bookmark', { action: remove ? 'remove' : 'add' })
}

export function OfferBookmarkButton({id,cabinetPreview=false}:{id:string;cabinetPreview?:boolean}) {
  const active = useSyncExternalStore(subscribeToSaved, readSaved).includes(id)
  const label = active ? 'Убрать из избранного' : 'Добавить в избранное'
  return <button className="market-bookmark-action" type="button" aria-pressed={active}
    aria-label={label} title={label} onClick={()=> { toggleSaved(id,cabinetPreview); }}>
    <Bookmark size={21} fill={active ? 'currentColor' : 'none'} aria-hidden="true"/>
  </button>
}

function DockAssistant({id,onOpen}:{id:string;onOpen:()=>void}) {
  return <button className="market-dock__assistant" type="button" id={id} aria-label="Открыть beeGPT"
    aria-haspopup="dialog" aria-controls="market-assistant-dialog" onClick={onOpen}>
    <img src={beegptLogo} width="127" height="48" alt=""/>
  </button>
}

export function MarketDock({onBookmarks,onAssistant}:{onBookmarks:()=>void;onAssistant:()=>void}) {
  return <nav className="market-dock" aria-label="Быстрые действия">
    <button className="market-dock__bookmark" id="market-dock-bookmarks" type="button"
      aria-label="Открыть избранное" aria-haspopup="dialog" aria-controls="market-bookmarks" onClick={onBookmarks}>
      <Bookmark size={22} aria-hidden="true"/>
    </button>
    <DockAssistant id="market-dock-assistant" onOpen={onAssistant}/>
  </nav>
}

type Props = {
  open:boolean
  offers:MarketOffer[]
  loading:boolean
  error:boolean
  onRetry:()=>void
  onClose:()=>void
  onAssistant:()=>void
}

export function MarketBookmarks({open,offers,loading,error,onRetry,onClose,onAssistant}:Props) {
  const ids = useSyncExternalStore(subscribeToSaved, readSaved)
  const byId = new Map(offers.map(offer => [offer.id,offer]))
  const available = ids.flatMap(id => byId.get(id) ?? [])
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const restore = useRef<{control:string;top:number} | null>(null)

  useLayoutEffect(()=>{
    const sheet = dialog.current
    if (!sheet) return
    if (!open) {
      if (sheet.open) {
        sheet.close()
        if (!restore.current) document.getElementById('market-dock-bookmarks')?.focus({preventScroll:true})
      }
      return
    }
    if (!sheet.open) {
      sheet.showModal()
      title.current?.focus({preventScroll:true})
      sheet.scrollTop = 0
    }
    if (restore.current && !loading) {
      const {control,top} = restore.current
      sheet.scrollTop = top
      const target = document.getElementById(control) ?? title.current
      target?.focus({preventScroll:true})
      restore.current = null
    }
  },[open,loading,offers,ids])

  function remember(control:string) {
    restore.current = {control,top:dialog.current?.scrollTop ?? 0}
  }
  return <dialog id="market-bookmarks" ref={dialog} className="market-bookmarks ym-hide-content" aria-labelledby="market-bookmarks-title"
    onCancel={event=>{event.preventDefault();onClose()}}>
    {open && <div className="market-bookmarks__content">
      <button className="market-bookmarks__back" type="button" aria-label="Назад из избранного" onClick={onClose}>
        <ArrowLeft size={21} aria-hidden="true"/>
      </button>
      <h2 id="market-bookmarks-title" tabIndex={-1} ref={title}>избранное</h2>
      {!ids.length ? <EmptyBookmarks/> : error ? <div role="alert" className="market-bookmarks__state">
        <p>Не удалось загрузить сохранённые предложения.</p>
        <button type="button" className="bl-btn" onClick={onRetry}>Повторить</button>
      </div> : loading ? <p role="status" className="market-bookmarks__state">Загружаем предложения…</p>
        : available.length ? <ul className="market-bookmarks__list">{available.map(offer=>
          <li key={offer.id}><BenefitCard offer={offer} placement="bookmarks"
            onNavigate={id=> { remember('market-bookmark-'+id); }}/></li>)}</ul> : <EmptyBookmarks/>}
      <div className="market-dock market-dock--bookmarks">
        <DockAssistant id="market-bookmarks-assistant" onOpen={()=>{remember('market-bookmarks-assistant');onAssistant()}}/>
      </div>
    </div>}
  </dialog>
}

function EmptyBookmarks() {
  return <p role="status" className="market-bookmarks__state">тут пока пусто<br/>добавляйте и возвращайтесь</p>
}
