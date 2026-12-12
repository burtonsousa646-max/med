import { useEffect, useRef, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { OfferGeoMap } from './OfferGeoMap'
import { hasYandexOfferMap, mountYandexOfferMap, type YandexOfferMapOptions } from './yandex-offer-map'

type Props = Pick<YandexOfferMapOptions,'points'|'interactive'|'userPosition'|'onSelect'> & {label:string; className:string}

export function YandexOfferMap(props:Props) {
  const {className,interactive,label} = props
  const host = useRef<HTMLDivElement>(null)
  const controller = useRef<ReturnType<typeof mountYandexOfferMap> | undefined>(undefined)
  const [unavailable,setUnavailable] = useState(!hasYandexOfferMap)
  const [ready,setReady] = useState(false)
  const options = useRef<YandexOfferMapOptions>(props)
  options.current = {...props,onReady:()=> { setReady(true); },onError:()=> { setUnavailable(true); }}
  useEffect(()=>{
    if (unavailable || !host.current) return
    const map = mountYandexOfferMap(host.current,options.current)
    controller.current = map
    return ()=>{map.destroy(); controller.current=undefined}
  },[unavailable,interactive])
  useEffect(()=>{controller.current?.update(options.current)},[props])

  if (unavailable) return <OfferGeoMap {...props}/>
  return <div className={'yandex-offer-map '+className} data-map-provider="yandex">
    <div className="yandex-offer-canvas" ref={host} role="region" aria-label={label+' · Яндекс Карты'}/>
    {!ready && <span className="offer-geo-loading" role="status">Загружаем карту…</span>}
    {interactive && ready && <div className="yandex-offer-zoom" role="group" aria-label="Масштаб карты">
      <button type="button" aria-label="Приблизить" onClick={()=>controller.current?.zoomBy(1)}><Plus size={18}/></button>
      <button type="button" aria-label="Отдалить" onClick={()=>controller.current?.zoomBy(-1)}><Minus size={18}/></button>
    </div>}
  </div>
}
