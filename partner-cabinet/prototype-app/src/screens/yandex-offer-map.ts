import type { GeoMapPoint } from './OfferGeoMap'
import './yandex-offer-map.css'

type Coordinates = {latitude:number; longitude:number}
type Position = [number, number]
type Camera = {center: Coordinates; zoom:number}
type Location = {center:Position; zoom:number} | {bounds:[Position, Position]}
type Entity = object
type LayerState = {getLayerState(id:string, type:'tile'): {tilesReady:number; tilesLoaded:number; tilesTotal:number} | undefined}
type SdkMap = {
  center:Position; zoom:number
  addChild(entity:Entity):void; removeChild(entity:Entity):void
  setLocation(location:Location):void; destroy():void
}
type YandexSdk = {
  ready:Promise<unknown>
  YMap:new(host:HTMLElement, options:{location:Location; margin:number[]; mode:'raster'; behaviors?:string[]})=>SdkMap
  YMapDefaultSchemeLayer: {new(options:object):Entity; defaultProps:{source:string}}
  YMapDefaultFeaturesLayer:new(options:object)=>Entity
  YMapListener:new(options:{onStateChanged:(state:LayerState)=>void})=>Entity
  YMapMarker:new(options:{coordinates:Position; zIndex?:number}, element:HTMLElement)=>Entity
}

declare global { interface Window { ymaps3?:YandexSdk } }

export type YandexOfferMapOptions = {
  points:GeoMapPoint[]
  userPosition?:Coordinates | null
  userLabel?:string
  camera?:Camera
  interactive:boolean
  onSelect?:(key:string)=>void
  onReady?:()=>void
  onError?:()=>void
}

const configuredKey: unknown = import.meta.env.VITE_YANDEX_MAPS_API_KEY
const apiKey = typeof configuredKey === 'string' ? configuredKey.trim() : ''
export const hasYandexOfferMap = Boolean(apiKey)
let sdkPromise:Promise<YandexSdk> | undefined
let failedSdk:YandexSdk | undefined
const timeout = 8_000

function loadSdk() {
  if (!hasYandexOfferMap) return Promise.reject(new Error('Ключ карты не настроен'))
  if (sdkPromise) return sdkPromise
  sdkPromise = new Promise<YandexSdk>((resolve,reject) => {
    const script = document.createElement('script')
    const timer = window.setTimeout(failed, timeout)
    let active = true
    let candidate:YandexSdk | undefined
    function failed() {
      if (!active) return
      active = false
      window.clearTimeout(timer)
      script.onload = script.onerror = null
      if (candidate) failedSdk = candidate
      if (candidate && script.isConnected && window.ymaps3===candidate
        && Object.getOwnPropertyDescriptor(window,'ymaps3')?.configurable) delete window.ymaps3
      script.remove()
      reject(new Error('Не удалось загрузить Яндекс Карты'))
    }
    function loaded() {
      candidate = window.ymaps3
      if (!candidate?.ready || typeof candidate.ready.then !== 'function' || candidate===failedSdk) { failed(); return; }
      const sdk = candidate
      void sdk.ready.then(() => {
        if (!active) return
        active = false
        window.clearTimeout(timer)
        resolve(sdk)
      }, failed)
    }
    if (window.ymaps3 && window.ymaps3 !== failedSdk) { loaded(); return; }
    script.src = `https://api-maps.yandex.ru/v3/?${new URLSearchParams({apikey:apiKey,lang:'ru_RU'}).toString()}`
    script.async = true
    script.onload = loaded
    script.onerror = failed
    document.head.append(script)
  }).catch((error:unknown)=>{sdkPromise=undefined; throw error})
  return sdkPromise
}

const lngLat = (point:Coordinates):Position => [point.longitude,point.latitude]

function frame({points,userPosition,camera}:YandexOfferMapOptions):Location {
  if (camera) return {center:lngLat(camera.center),zoom:camera.zoom}
  // В публичном каталоге адреса с координатами уже отсортированы от ближайшего.
  const places = userPosition ? [userPosition,...points.slice(0,1)] : points
  if (!places.length) return {center:[68,58],zoom:3}
  const lons = places.map(point=>point.longitude), lats = places.map(point=>point.latitude)
  const west = Math.min(...lons), east = Math.max(...lons), south = Math.min(...lats), north = Math.max(...lats)
  if (east===west && north===south) return {center:[west,south],zoom:16}
  return {bounds:[[west,north],[east,south]]}
}

function pin(point:GeoMapPoint, choose?:()=>void) {
  const element = document.createElement(choose ? 'button' : 'span')
  element.className = 'yandex-offer-pin'
  element.dataset.yandexOfferKey = point.key
  if (element instanceof HTMLButtonElement && choose) {
    element.type = 'button'
    element.setAttribute('aria-label',point.label)
    element.title = point.label
    element.onclick = event=>{event.stopPropagation(); choose()}
  } else element.setAttribute('aria-hidden','true')
  element.textContent = (point.brand || point.label).trim().slice(0,1)
  if (point.image) {
    const img = document.createElement('img')
    img.alt = ''
    img.src = point.image
    img.onerror = ()=> { img.remove(); }
    element.append(img)
  }
  return element
}

export function mountYandexOfferMap(host:HTMLElement, initial:YandexOfferMapOptions) {
  let options = initial
  let sdk:YandexSdk | undefined
  let map:SdkMap | undefined
  let disposed = false
  let ready = false
  let tileTimer:number | undefined
  let cameraKey = ''
  let userKey = ''
  let user:Entity | undefined
  const markers = new Map<string,{entity:Entity; signature:string}>()

  function destroy() {
    disposed = true
    window.clearTimeout(tileTimer)
    map?.destroy()
    map = undefined
    markers.clear()
  }
  function failed() {
    if (disposed) return
    destroy()
    options.onError?.()
  }
  function draw() {
    if (!map || !sdk) return
    const location = frame(options)
    const nextCamera = JSON.stringify(location)
    if (cameraKey !== nextCamera) map.setLocation(location)
    cameraKey = nextCamera
    const currentKeys = new Set(options.points.map(point=>point.key))
    for (const [key,marker] of markers) {
      if (!currentKeys.has(key)) {map.removeChild(marker.entity); markers.delete(key)}
    }
    for (const point of options.points) {
      const clickable = options.interactive && !!options.onSelect
      const signature = JSON.stringify([point.latitude,point.longitude,point.label,point.brand,point.image,clickable])
      const previous = markers.get(point.key)
      if (previous?.signature === signature) continue
      if (previous) map.removeChild(previous.entity)
      const content = pin(point,clickable ? ()=>options.onSelect?.(point.key) : undefined)
      const entity = new sdk.YMapMarker({coordinates:lngLat(point)},content)
      map.addChild(entity)
      markers.set(point.key,{entity,signature})
    }
    const position = options.userPosition
    const userLabel = options.userLabel || 'Ваше местоположение'
    const nextUser = position ? JSON.stringify([lngLat(position),userLabel]) : ''
    if (userKey===nextUser) return
    userKey = nextUser
    if (user) map.removeChild(user)
    user = undefined
    if (position) {
      const dot = document.createElement('span')
      dot.className = 'yandex-offer-user'
      dot.setAttribute('role','img')
      dot.setAttribute('aria-label',userLabel)
      user = new sdk.YMapMarker({coordinates:lngLat(position),zIndex:1000},dot)
      map.addChild(user)
    }
  }

  void loadSdk().then(loaded=>{
    if (disposed) return
    sdk = loaded
    const location = frame(options)
    cameraKey = JSON.stringify(location)
    const margin = options.interactive ? [72,32,40,32] : [46,32,102,32]
    map = new sdk.YMap(host,{location,mode:'raster',margin,...(!options.interactive && {behaviors:[]})})
    const ground = sdk.YMapDefaultSchemeLayer.defaultProps.source + ':ground'
    tileTimer = window.setTimeout(failed, timeout)
    map.addChild(new sdk.YMapListener({onStateChanged:state=>{
      const layer = state.getLayerState(ground,'tile')
      if (!layer || disposed) return
      if (layer.tilesReady>0 && layer.tilesLoaded>0) {
        window.clearTimeout(tileTimer)
        tileTimer = undefined
        if (!ready) {ready = true; options.onReady?.()}
      } else if (ready && layer.tilesTotal>0 && tileTimer===undefined) {
        tileTimer = window.setTimeout(failed,timeout)
      }
    }}))
    map.addChild(new sdk.YMapDefaultSchemeLayer({}))
    map.addChild(new sdk.YMapDefaultFeaturesLayer({}))
    draw()
  }).catch(failed)

  return {
    update(next:YandexOfferMapOptions) {
      options = next
      try { draw() } catch { failed() }
    },
    getCamera():Camera | undefined {
      if (map) return {center:{latitude:map.center[1],longitude:map.center[0]},zoom:map.zoom}
    },
    zoomBy(step:number) {
      if (map) map.setLocation({center:map.center,zoom:Math.min(19,Math.max(2,map.zoom+step))})
    },
    destroy,
  }
}
