import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MarketOffer } from '../../shared/market'
import { districtPoint } from './market-nearby'
import { summaryFor } from './BenefitCard'
import { useMarketLocation, type LocationStatus, type MarketPosition } from './useMarketLocation'
import { hasYandexOfferMap, mountYandexOfferMap } from './yandex-offer-map'

const assetBase = `${import.meta.env.BASE_URL}nearby-map`

type Place = {
  id: string; brand: string; benefit: string; title: string; group: string; image: string
  distance: number; angle: number
}
type MapCallbacks = {
  onOpenChange: (open: boolean) => void
  onCityChange: (open: boolean) => void
  onAreaChange: (fromCenter: boolean, radius: number) => void
  onOffer: (id: string, trigger: HTMLElement) => void
  onRetry: () => void
  onStateChange: (state: object) => void
  onUseLocation: () => void
  onUseDemo: () => void
}
type MapOptions = MapCallbacks & {
  places: Place[]; open: boolean; cityOpen: boolean; fromCenter: boolean; radius: number; assetBase: string
  loading: boolean; error: boolean; initialState?: object
  position: MarketPosition | null; geoStatus: LocationStatus
  mountYandex?: typeof mountYandexOfferMap
}
type MapInstance = { update: (options: MapOptions) => void; destroy: () => void }
declare global {
  interface Window { MarketNearbyMap?: { mount: (host: HTMLElement, options: MapOptions) => MapInstance } }
}

let assets: Promise<void> | undefined
let assetsReady = false
function loadMapAssets() {
  if (assets) return assets
  const style = document.createElement('link')
  style.rel = 'stylesheet'
  style.href = `${assetBase}/view.css`
  const script = document.createElement('script')
  script.src = `${assetBase}/view.js`
  const elements = window.MarketNearbyMap ? [style] : [style, script]
  assets = Promise.all(elements.map(element => new Promise<void>((resolve, reject) => {
    element.onload = () => { resolve(); }
    element.onerror = () => { reject(new Error('Не удалось загрузить карту')); }
    document.head.append(element)
  }))).then(() => {
    if (!window.MarketNearbyMap) throw new Error('Не удалось загрузить карту')
    assetsReady = true
  }).catch((error: unknown) => {
    elements.forEach(element => { element.remove(); })
    assets = undefined
    throw error
  })
  return assets
}

type Props = Omit<MapOptions, 'places' | 'assetBase' | 'geoStatus' | 'onUseLocation' | 'onUseDemo' | 'mountYandex'> & {
  items: MarketOffer[]
  onPosition: (position: MarketPosition | null) => void
  onGeoRadius: (radius: number) => void
}
export function DistrictMap(props: Props) {
  const { items, open, cityOpen, fromCenter, radius, loading, error, position } = props
  const callbacks = useRef(props)
  callbacks.current = props
  const {status: geoStatus, locate, clear} = useMarketLocation(point => {
    props.onPosition(point)
    props.onGeoRadius(0)
    if (point && cityOpen) props.onCityChange(false)
  })
  const initialState = useRef(props.initialState)
  const host = useRef<HTMLDivElement>(null)
  const instance = useRef<MapInstance | undefined>(undefined)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(assetsReady ? 'ready' : 'loading')
  const places = useMemo(() => items.flatMap(offer => {
    const point = districtPoint(offer.id)
    if (!point) return []
    const { brand, benefit } = summaryFor(offer)
    return [{ ...point, id: offer.id, brand, benefit, title: offer.offer.title, group: offer.group, image: offer.image }]
  }), [items])
  const options = useMemo<MapOptions>(() => ({
    places, open, cityOpen, fromCenter, radius, loading, error, position, geoStatus, assetBase, initialState: initialState.current,
    mountYandex: hasYandexOfferMap ? mountYandexOfferMap : undefined,
    onOpenChange: value => { callbacks.current.onOpenChange(value); },
    onCityChange: value => { callbacks.current.onCityChange(value); },
    onAreaChange: (center, value) => {
      if (!center && position) callbacks.current.onGeoRadius(value)
      else {
        if (center) clear()
        callbacks.current.onAreaChange(center, value)
      }
    },
    onUseLocation: locate,
    onUseDemo: () => {
      clear()
      if (!cityOpen) callbacks.current.onAreaChange(false, 0)
    },
    onOffer: (id, trigger) => { callbacks.current.onOffer(id, trigger); },
    onStateChange: state => { callbacks.current.onStateChange(state); },
    onRetry: () => { callbacks.current.onRetry(); },
  }), [places, open, cityOpen, fromCenter, radius, loading, error, position, geoStatus, locate, clear])

  useEffect(() => {
    if (status !== 'loading') return
    let live = true
    void loadMapAssets().then(() => { if (live) setStatus('ready') }, () => { if (live) setStatus('error') })
    return () => { live = false }
  }, [status])
  useLayoutEffect(() => {
    if (status !== 'ready' || !host.current || !window.MarketNearbyMap) return
    if (instance.current) instance.current.update(options)
    else instance.current = window.MarketNearbyMap.mount(host.current, options)
  }, [status, options])
  useLayoutEffect(() => () => {
    instance.current?.destroy()
    instance.current = undefined
  }, [])

  return <section id="market-nearby" aria-label="Предложения рядом">
    {status === 'loading' && <p role="status">Загружаем карту…</p>}
    {status === 'error' && <div role="alert">Не удалось загрузить карту.{' '}
      <button className="bl-btn" onClick={() => { setStatus('loading'); }}>Повторить</button>{' '}
      {cityOpen ? <button className="bl-btn" onClick={() => { props.onCityChange(false); }}>{open ? 'К карте' : 'К предложениям'}</button>
        : open && <button className="bl-btn" onClick={() => { props.onOpenChange(false); }}>К предложениям</button>}
    </div>}
    <div ref={host}/>
  </section>
}
