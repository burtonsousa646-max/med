import { analytics } from '../analytics'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowUpRight, ChevronDown, LayoutGrid, LocateFixed, MapPin, Ticket, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router'
import { beelineOffers } from '../../shared/beeline-benefits'
import { marketOfferPath, type MarketNearbyItem, type MarketNearbyResponse } from '../../shared/market'
import { Chip } from '../ui'
import type { GeoMapPoint } from './OfferGeoMap'
import { YandexOfferMap } from './YandexOfferMap'
import { priceText } from './BenefitCard'
import { useOfferExposure } from './OfferExposure'
import { marketRequest } from './market-request'
import { useMarketLocation, type LocationStatus } from './useMarketLocation'
import './published-nearby.css'

type Item = MarketNearbyItem
type Coordinates = NonNullable<Item['point']>

const itemKey = (item: Item) => JSON.stringify([item.offerId, item.address])
const cityFormat = new Intl.Collator('ru-RU')
const numberFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 })
const externalOfferIds = new Set(beelineOffers.map(offer => offer.id))

function addressCity(address: string) {
  const parts = address.split(',').map(part => part.trim())
  for (const part of parts) {
    const city = /^(?:город\s+|г\.\s*)([а-яё][а-яё\s-]*)$/iu.exec(part)?.[1]?.trim()
    if (city) return city
  }
  const first = parts[0]
  if (['Москва', 'Санкт-Петербург', 'Севастополь'].includes(first)) return first
  if (/^[А-ЯЁ][а-яё-]+(?:[ -][А-ЯЁа-яё][а-яё-]+)*$/u.test(first)
    && !/(?:республ|область|край|район|округ|улица|площадь|набережная|проспект|переулок|бульвар|шоссе|проезд)/iu.test(first)
    && parts.slice(1).some(part => /^(?:ул\.|улица\s|пр-т\s|проспект\s|пл\.|пер\.|переулок\s|наб\.|шоссе\s)/iu.test(part))) return first
  return ''
}

function distanceMeters(from: Coordinates, to: Coordinates) {
  const radians = Math.PI / 180
  const dLat = (to.latitude - from.latitude) * radians
  const dLon = (to.longitude - from.longitude) * radians
  const haversine = Math.sin(dLat / 2) ** 2 + Math.cos(from.latitude * radians) * Math.cos(to.latitude * radians) * Math.sin(dLon / 2) ** 2
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, haversine)))
}

function distanceLabel(meters: number) {
  return meters < 1000 ? numberFormat.format(Math.round(meters)) + ' м' : numberFormat.format(meters / 1000) + ' км'
}

const locationMessages: Record<LocationStatus, string> = {
  idle: '', ready: '', pending: 'Определяем местоположение…',
  denied: 'Доступ к геолокации закрыт. Разрешите его в браузере или выберите город вручную.',
  unavailable: 'Браузер не поддерживает геолокацию. Выберите город вручную.',
  error: 'Не удалось определить местоположение. Попробуйте ещё раз.',
}

function NearbyRow({ item, distance, returnTo, onNavigate, register }: {
  item: Item; distance?: string; returnTo: string; onNavigate: (key: string) => void
  register: (key: string, anchor: HTMLAnchorElement | null) => void
}) {
  const key = itemKey(item)
  const exposure = useOfferExposure(item.offerId, !externalOfferIds.has(item.offerId))
  return <li ref={element => { exposure.ref.current = element }} className="published-nearby__row">
    <Link ref={element => { register(key, element); }}
      to={marketOfferPath(item.offerId) + exposure.fragment}
      state={{fromCatalog: true, fromNearby: returnTo, selectedAddress: item.address}}
      onClick={event => {
        exposure.click()
        if (!event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && event.button === 0) onNavigate(key)
      }}
      onAuxClick={event => { if (event.button === 1) exposure.click() }}>
      {item.image ? <img src={item.image} alt="" loading="lazy"/> : <span className="published-nearby__art" aria-hidden="true"><Ticket size={21}/></span>}
      <span className="published-nearby__details"><span>{item.brand}</span>
        <strong>{priceText(item.benefit || item.title)}</strong>
        <span>{item.address}</span>
      </span>
      {distance && <span className="published-nearby__distance">{distance}</span>}
      <ArrowUpRight size={18} aria-hidden="true"/>
    </Link>
  </li>
}

export function PublishedNearby({ open, city, category, categories, position, onPosition, onCity, onCategory, onClose, onOpen, returnTo, restored, onNavigate }: {
  open: boolean; city: string; category: string; categories: Record<string, readonly [string, LucideIcon]>
  position: Coordinates | null; onPosition: (point: Coordinates | null) => void
  onCity: (city: string) => void; onCategory: (category: string) => void
  onClose: () => void; onOpen: () => void; returnTo: string; restored: string; onNavigate: (key: string) => void
}) {
  const query = useQuery({queryKey: ['market-nearby'], queryFn: ({signal}) => marketRequest<MarketNearbyResponse>('/nearby', signal),
    refetchInterval: 15_000, retry: false})
  const items = query.data?.items
  const listed = useMemo(() => (items ?? []).map(item => ({item, city: addressCity(item.address)})), [items])
  const cities = Array.from(new Set(listed.map(place => place.city).filter(Boolean))).sort(cityFormat.compare)
  const groups = new Set(listed.map(place => place.item.group))
  const visible = useMemo(() => {
    const rows = listed.filter(place => (!city || place.city === city) && (!category || place.item.group === category))
      .map(place => ({...place, meters: position && place.item.point ? distanceMeters(position, place.item.point) : undefined}))
    if (position) rows.sort((a, b) => (a.meters ?? Infinity) - (b.meters ?? Infinity))
    return rows
  }, [listed, city, category, position])
  const points = useMemo<GeoMapPoint[]>(() => visible.flatMap(({item}) => item.point ? [{
    key: itemKey(item), label: item.brand + ' — ' + item.address, brand: item.brand, image: item.image, ...item.point,
  }] : []), [visible])
  const dialog = useRef<HTMLDialogElement>(null)
  const previewButton = useRef<HTMLButtonElement>(null)
  const rowLinks = useRef(new Map<string, HTMLAnchorElement>())
  const wasOpen = useRef(open)
  const {status: geoStatus, locate, clear} = useMarketLocation(point => {
    onPosition(point)
    if (point) {
      onCity('')
      analytics.event('market_filter', { surface: 'nearby', filter: 'location' })
    }
  })
  const [collapsed, setCollapsed] = useState(false)
  const grab = useRef<{pointerId: number; y: number} | null>(null)
  const swiped = useRef(false)
  useEffect(() => {
    const modal = dialog.current
    if (open && modal && !modal.open) {
      modal.showModal()
      rowLinks.current.get(restored)?.focus()
    }
    if (!open) {
      if (wasOpen.current) previewButton.current?.focus({preventScroll: true})
      else rowLinks.current.get(restored)?.focus({preventScroll: true})
    }
    wasOpen.current = open
  }, [open, restored])
  const retryGeo = ['denied', 'unavailable', 'error'].includes(geoStatus)
  const locationActions = <div className="published-nearby__location ym-hide-content">
    <label className="published-nearby__city">
      <select aria-label="Город" value={position ? 'device-location' : city} onChange={event => { clear(); onCity(event.target.value); analytics.event('market_filter', { surface: 'nearby', filter: 'city' }) }}>
        {position && <option value="device-location" hidden disabled>Выбрать город</option>}
        <option value="">Все города</option>
        {city && !cities.includes(city) && <option>{city}</option>}
        {cities.map(name => <option key={name}>{name}</option>)}
      </select>
      <ChevronDown size={16} aria-hidden="true"/>
    </label>
    <button className="published-nearby__locate" type="button" aria-disabled={geoStatus === 'pending'}
      aria-describedby="published-location-status" onClick={locate}>
      <LocateFixed size={18} aria-hidden="true"/><span>{retryGeo ? 'Повторить геолокацию' : 'Моё местоположение'}</span>
    </button>
    <p className="published-nearby__feedback" role="status" id="published-location-status">
      {locationMessages[geoStatus] || (position ? 'Местоположение определено.' : '')}
    </p>
  </div>
  const hasMap = points.length > 0 || Boolean(position && visible.length)
  const map = (interactive: boolean) => hasMap && <div className="published-nearby__map-wrap ym-hide-content" onClick={interactive ? undefined : event => {
    if (event.target instanceof Element && !event.target.closest('a,button')) onOpen()
  }}>
    <YandexOfferMap points={points} label="Точки приёма клиентов" interactive={interactive}
      userPosition={position}
      className="published-nearby__map" onSelect={interactive ? key => rowLinks.current.get(key)?.click() : undefined}/>
  </div>
  const status = query.isError
    ? <p role="alert">Не удалось загрузить адреса. <button className="bl-btn bl-btn--s" type="button" onClick={() => void query.refetch()}>Повторить</button></p>
    : query.isPending ? <p role="status">Загружаем адреса…</p>
      : !visible.length ? <div role="status"><p>{city || category ? 'По этим фильтрам адресов нет.' : 'Пока нет предложений с адресами.'}</p>
        {(city || category) && <button className="bl-btn bl-btn--s" type="button" onClick={() => { onCity(''); onCategory('') }}>Сбросить фильтры</button>}
      </div> : null
  const renderRows = () => visible.map(({item, meters}) =>
    <NearbyRow key={itemKey(item)} item={item} returnTo={returnTo}
      distance={meters !== undefined ? distanceLabel(meters) : undefined}
      onNavigate={onNavigate} register={(key, anchor) => { if (anchor) rowLinks.current.set(key, anchor); else rowLinks.current.delete(key) }}/>)
  const addressNote = !status && points.length === 0 && <p className="published-nearby__address-note">Для этих адресов пока не указаны точки на карте.</p>

  if (!open) return <section className="published-nearby" id="market-nearby" aria-labelledby="market-nearby-heading">
    <header className="published-nearby__header">
      <h2 id="market-nearby-heading">рядом с вами</h2>
      {locationActions}
    </header>
    <div className="published-nearby__preview" data-map={!status && hasMap}>
      {!status && map(false)}
      <button ref={previewButton} className="bl-btn bl-btn--s published-nearby__open" type="button" aria-haspopup="dialog" onClick={onOpen}>
        <MapPin size={18} aria-hidden="true"/>Карта и адреса
      </button>
      {status || <ul className="published-nearby__list published-nearby__rail" aria-label="Адреса предложений рядом">{renderRows()}</ul>}
    </div>
    {addressNote}
  </section>

  return <dialog id="market-nearby" ref={dialog} className="published-nearby__dialog" data-collapsed={collapsed} aria-labelledby="market-nearby-title"
    onCancel={event => { event.preventDefault(); onClose() }}>
    {!status && map(true)}
    <header className="published-nearby__toolbar">
      <button className="bl-icon-btn" type="button" autoFocus aria-label="Закрыть карту и адреса" onClick={onClose}><ArrowLeft size={22} aria-hidden="true"/></button>
      {locationActions}
    </header>
    <div className="published-nearby__sheet">
      <button className="published-nearby__handle" type="button" aria-label={collapsed ? 'Развернуть список предложений' : 'Свернуть список предложений'}
        aria-expanded={!collapsed} aria-controls="market-nearby-results"
        onPointerDown={event => {
          swiped.current = false
          if (event.pointerType === 'touch' && event.isPrimary) {
            grab.current = {pointerId: event.pointerId, y: event.clientY}
            event.currentTarget.setPointerCapture(event.pointerId)
          }
        }}
        onPointerCancel={() => { grab.current = null }}
        onPointerUp={event => {
          if (grab.current?.pointerId !== event.pointerId) return
          const offset = event.clientY - grab.current.y
          grab.current = null
          if (Math.abs(offset) < 28) return
          swiped.current = true
          setCollapsed(offset > 0)
        }}
        onClick={event => {
          if (!swiped.current || event.detail === 0) setCollapsed(value => !value)
          swiped.current = false
        }}>
        <span aria-hidden="true"/>
      </button>
      <div className="published-nearby__title">
        <h2 id="market-nearby-title">рядом</h2>
        {city && <span>{city}</span>}
      </div>
      <div className="published-nearby__filters" role="group" aria-label="Категории рядом">
        <Chip on={!category} onClick={() => { onCategory(''); }}><LayoutGrid size={18} aria-hidden="true"/>Всё</Chip>
        {Object.entries(categories).filter(([key]) => groups.has(key) || key === category)
          .map(([key, [label, Icon]]) => <Chip key={key} on={key === category} onClick={() => { onCategory(key); }}><Icon size={18} aria-hidden="true"/>{label}</Chip>)}
      </div>
      <div className="published-nearby__results" id="market-nearby-results" hidden={collapsed}>
        {addressNote}
        {status || <ul className="published-nearby__list" aria-label="Адреса предложений">{renderRows()}</ul>}
      </div>
    </div>
  </dialog>
}
