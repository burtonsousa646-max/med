import { useEffect, useRef, useState } from 'react'
import './offer-geo-map.css'

type Coordinates = { latitude: number; longitude: number }
export type GeoMapPoint = Coordinates & { key: string; label: string; brand?: string; image?: string }
type Props = {
  points: GeoMapPoint[]
  onPick?: (point: Coordinates) => void
  onSelect?: (key: string) => void
  label?: string
  initialCenter?: Coordinates
  userPosition?: Coordinates | null
  interactive?: boolean
  className?: string
  onReadyChange?: (ready: boolean) => void
}

type Position = [number, number]
type MapLatLng = { lat: number; lng: number; wrap(): MapLatLng }
type LeafletMap = {
  setView(center: Position, zoom: number): void
  fitBounds(points: Position[], options: { padding: Position; maxZoom: number; animate: boolean }): void
  on(event: 'click', handler: (event: { latlng: MapLatLng }) => void): void
  getCenter(): MapLatLng
  getZoom(): number
  invalidateSize(options: { pan: boolean }): void
  remove(): void
}
type Tiles = {
  on(event: string, handler: () => void): Tiles
  addTo(map: LeafletMap): Tiles
}
type Marker = {
  addTo(map: LeafletMap): Marker
  on(event: 'click', handler: () => void): Marker
  getElement(): HTMLElement | undefined
  remove(): void
}
type Leaflet = {
  map(host: HTMLElement, options: Record<string, unknown>): LeafletMap
  tileLayer(url: string, options: Record<string, unknown>): Tiles
  marker(point: Position, options: Record<string, unknown>): Marker
  divIcon(options: Record<string, unknown>): unknown
  control: { zoom(options: Record<string, string>): { addTo(map: LeafletMap): void } }
}

declare global { interface Window { L?: Leaflet } }

let leafletAssets: Promise<Leaflet> | undefined
function loadLeaflet() {
  if (leafletAssets) return leafletAssets
  const root = import.meta.env.BASE_URL + 'vendor/leaflet/'
  const style = document.createElement('link')
  style.rel = 'stylesheet'
  style.href = root + 'leaflet.css'
  const script = document.createElement('script')
  script.src = root + 'leaflet.js'
  const elements = [style, script]
  leafletAssets = Promise.all(elements.map(element => new Promise<void>((resolve, reject) => {
    element.onload = () => { resolve(); }
    element.onerror = () => { reject(new Error('Не удалось загрузить карту')); }
    document.head.append(element)
  }))).then(() => {
    if (!window.L) throw new Error('Не удалось открыть карту')
    return window.L
  }).catch((error: unknown) => {
    elements.forEach(element => { element.remove(); })
    leafletAssets = undefined
    throw error
  })
  return leafletAssets
}

function position(point: Coordinates): Position { return [point.latitude, point.longitude] }
function frame(map: LeafletMap, points: GeoMapPoint[], center?: Coordinates, user?: Coordinates | null) {
  if (user) {
    // Витрина передаёт точки по удалённости. В кадре остаются пользователь и ближайшее предложение.
    if (points.length) map.fitBounds([position(user), position(points[0])], {padding: [32, 36], maxZoom: 16, animate: false})
    else map.setView(position(user), 15)
    return
  }
  const first = points.at(0) ?? center
  if (points.length > 1) map.fitBounds(points.map(position), { padding: [28, 32], maxZoom: 16, animate: false })
  else if (first) map.setView(position(first), 16)
  else map.setView([58, 68], 3)
}

type MapState = { map: LeafletMap; lib: Leaflet }
type Status = 'loading' | 'ready' | 'error'

export function OfferGeoMap(props: Props) {
  const { points, interactive = true, label = 'Карта точек продаж', className = '' } = props
  const host = useRef<HTMLDivElement>(null)
  const current = useRef(props)
  current.current = props
  const ready = useRef(false)
  const frameKey = useRef('')
  const retryCamera = useRef<{ center: Position; zoom: number } | null>(null)
  const [runtime, setRuntime] = useState<MapState | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<Status>('loading')
  const selectable = Boolean(props.onSelect)
  const picking = Boolean(props.onPick)
  const coordinatesKey = JSON.stringify([points.map(position), props.initialCenter && position(props.initialCenter), props.userPosition && position(props.userPosition)])
  const latestKey = useRef(coordinatesKey)
  latestKey.current = coordinatesKey

  useEffect(() => {
    const element = host.current
    if (!element) return
    let disposed = false
    let map: LeafletMap | undefined
    let observer: ResizeObserver | undefined
    let removeKeyboard: (() => void) | undefined
    function update(next: Status) {
      if (disposed) return
      ready.current = next === 'ready'
      setStatus(next)
      current.current.onReadyChange?.(ready.current)
    }
    update('loading')
    void loadLeaflet().then(lib => {
      if (disposed) return
      map = lib.map(element, {
        zoomControl: false, dragging: interactive, touchZoom: interactive, keyboard: interactive,
        doubleClickZoom: interactive, scrollWheelZoom: interactive && picking, boxZoom: interactive,
        zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false,
        minZoom: 2, maxZoom: 19,
      })
      const activeMap = map
      frameKey.current = latestKey.current
      if (retryCamera.current) {
        const { center, zoom } = retryCamera.current
        activeMap.setView(center, zoom)
        retryCamera.current = null
      } else {
        frame(activeMap, current.current.points, current.current.initialCenter, current.current.userPosition)
      }
      if (interactive) lib.control.zoom({ zoomInTitle: 'Приблизить', zoomOutTitle: 'Отдалить' }).addTo(activeMap)
      const tiles = lib.tileLayer(import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, maxNativeZoom: 19, updateWhenIdle: true,
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      })
      let tileFailed = false
      tiles.on('loading', () => { tileFailed = false; update('loading') })
      tiles.on('tileerror', () => { tileFailed = true })
      tiles.on('load', () => { update(tileFailed ? 'error' : 'ready'); })
      tiles.addTo(activeMap)
      const pick = (latlng: MapLatLng) => {
        if (!ready.current) return
        const { lat, lng } = latlng.wrap()
        current.current.onPick?.({ latitude: lat, longitude: lng })
      }
      if (interactive && picking) {
        activeMap.on('click', event => { pick(event.latlng); })
        const keydown = (event: KeyboardEvent) => {
          if (event.key === 'Enter' && event.target === element) {
            event.preventDefault()
            pick(activeMap.getCenter())
          }
        }
        element.addEventListener('keydown', keydown)
        removeKeyboard = () => { element.removeEventListener('keydown', keydown); }
      }
      observer = new ResizeObserver(() => {
        activeMap.invalidateSize({ pan: true })
        if (!picking && element.clientWidth && element.clientHeight) {
          frame(activeMap, current.current.points, current.current.initialCenter, current.current.userPosition)
        }
      })
      observer.observe(element)
      setRuntime({ map: activeMap, lib })
    }).catch(() => { update('error'); })
    return () => {
      disposed = true
      observer?.disconnect()
      removeKeyboard?.()
      map?.remove()
      setRuntime(null)
    }
  }, [attempt, interactive, picking])

  useEffect(() => {
    if (!runtime || frameKey.current === coordinatesKey) return
    frameKey.current = coordinatesKey
    if (!picking) frame(runtime.map, current.current.points, current.current.initialCenter, current.current.userPosition)
  }, [coordinatesKey, picking, runtime])

  useEffect(() => {
    if (!runtime || !props.userPosition) return
    const icon = runtime.lib.divIcon({className: 'offer-geo-user', iconSize: [18, 18], iconAnchor: [9, 9]})
    const marker = runtime.lib.marker(position(props.userPosition), {
      icon, title: 'Ваше местоположение', keyboard: false, interactive: false, zIndexOffset: 1000,
    }).addTo(runtime.map)
    const element = marker.getElement()
    element?.setAttribute('role', 'img')
    element?.setAttribute('aria-label', 'Ваше местоположение')
    return () => { marker.remove(); }
  }, [props.userPosition, runtime])

  useEffect(() => {
    if (!runtime) return
    const { lib, map } = runtime
    const markers = points.map(point => {
      const pin = document.createElement('span')
      pin.className = picking ? 'offer-geo-pin' : 'offer-geo-stamp'
      if (!picking) {
        pin.textContent = (point.brand || point.label).trim().slice(0, 1)
        if (point.image) {
          const image = document.createElement('img')
          image.src = point.image
          image.alt = ''
          image.onerror = () => { image.remove(); }
          pin.append(image)
        }
      }
      const icon = lib.divIcon({ className: 'offer-geo-marker', html: pin, iconSize: [44, 44], iconAnchor: picking ? [22, 42] : [22, 22] })
      const marker = lib.marker(position(point), { icon, title: point.label, keyboard: interactive && selectable, interactive: interactive && selectable }).addTo(map)
      if (interactive && selectable) {
        marker.on('click', () => current.current.onSelect?.(point.key))
        marker.getElement()?.setAttribute('aria-label', point.label)
      }
      return marker
    })
    return () => { markers.forEach(marker => { marker.remove(); }); }
  }, [points, runtime, interactive, selectable, picking])

  function retry() {
    if (runtime) {
      const center = runtime.map.getCenter()
      retryCamera.current = { center: [center.lat, center.lng], zoom: runtime.map.getZoom() }
    }
    setAttempt(value => value + 1)
  }

  return <div className={'offer-geo-map ' + className}>
    <div className="offer-geo-canvas" ref={host} role="region" aria-label={label}
      aria-description={picking ? 'Стрелки перемещают карту, Enter выбирает точку в центре.' : undefined} tabIndex={interactive ? 0 : undefined} />
    {interactive && picking && <span className="offer-geo-crosshair" aria-hidden="true" />}
    {status === 'loading' && <span role="status" className="offer-geo-loading">Загружаем карту…</span>}
    {status === 'error' && <div className="offer-geo-failure" role="status">
      <span>Не удалось загрузить карту</span>
      <button type="button" className="bl-btn" onClick={retry}>Повторить</button>
    </div>}
  </div>
}
