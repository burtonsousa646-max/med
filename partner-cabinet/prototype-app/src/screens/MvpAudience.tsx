import { type ReactNode, useId, useRef, useState } from 'react'
import { MapPin, MapPinCheck, Plus, SlidersHorizontal, Sparkles, X } from 'lucide-react'
import { normalizeOfferAddress } from '../../shared/offer-location'
import { addressError, areaOf, audienceLimits, filters, geo, modeOf, targetingErrors, whenLabel, type MvpTargeting } from '../../shared/mvp-promo'
import { ChoiceChips } from './ChoiceChips'
import { OfferGeoMap, type GeoMapPoint } from './OfferGeoMap'
import { OfferAddressInput } from './OfferAddressInput'

type TargetingProps = { value:MvpTargeting; showErrors?:boolean; onChange:(patch:Partial<MvpTargeting>)=>void }

type LocationPoint = NonNullable<MvpTargeting['locationPoints']>[number]
type Coordinates = Pick<GeoMapPoint, 'latitude' | 'longitude'>

function LocationPicker({ address, saved, id, onSave, onClose }: {
  address:string; saved?:LocationPoint; id:string;
  onSave:(point:Coordinates | null)=>void; onClose:()=>void
}) {
  const [picked,setPicked] = useState<Coordinates>()
  const [ready,setReady] = useState(false)
  const point = picked ?? saved
  return <section className="mvp-location-picker" id={id} role="region" aria-label="Точка на карте">
    <p className="mvp-location-picker__address">{address}</p>
    <p className="bl-caption">Укажите место, где клиент сможет воспользоваться предложением.</p>
    <OfferGeoMap className="mvp-location-picker__map" label="Выбор точки продаж"
      initialCenter={saved} interactive onReadyChange={setReady}
      points={point ? [{key:'location',label:address,latitude:point.latitude,longitude:point.longitude}] : []}
      onPick={setPicked}/>
    {ready && <p className="bl-caption" role="status">{picked ? 'Точка выбрана. Сохраните её, чтобы использовать на витрине.'
      : saved ? 'Точка подтверждена. На карте можно указать новое место.' : 'Точку ещё не указали.'}</p>}
    <div className="bl-row mvp-location-picker__actions">
      <button className="bl-btn bl-btn--s bl-btn--primary" type="button" disabled={!ready || !picked}
        onClick={()=>{if (ready && picked) onSave(picked)}}>Сохранить точку</button>
      {saved && <button className="bl-btn bl-btn--s" type="button" onClick={()=> { onSave(null); }}>Сбросить точку</button>}
      <button className="bl-btn bl-btn--s bl-btn--ghost" type="button" onClick={onClose}>Отмена</button>
    </div>
  </section>
}

export function OfferLocations({ value: t, onChange, showErrors=false, children }: TargetingProps & { children?: ReactNode }) {
  const addresses = t.addresses?.length ? t.addresses : ['']
  const errors = addresses.map((_,i)=>addressError(addresses,i))
  const firstInvalid = errors.findIndex(Boolean)
  const canAdd = addresses.length < 10
  const inputs = useRef<(HTMLInputElement|null)[]>([])
  const offlinePoints = useRef<LocationPoint[]>([])
  const [active,setActive] = useState<number>()
  const toggle = useRef<HTMLButtonElement>(null)
  const pickerId = useId()
  const points = t.locationPoints ?? []
  function closePicker(restoreFocus=false) {
    setActive(undefined)
    if (restoreFocus) toggle.current?.focus()
  }
  function otherPoints(address:string) {
    return points.filter(point=>normalizeOfferAddress(point.address)!==normalizeOfferAddress(address))
  }
  function changeAddresses(next:string[], changedAddress:string, changedIndex:number) {
    closePicker()
    const matchesAnotherRow = addresses.some((address, index)=>
      index!==changedIndex && normalizeOfferAddress(address)===normalizeOfferAddress(changedAddress))
    const remaining = otherPoints(changedAddress)
    onChange({addresses:next, ...(!matchesAnotherRow && remaining.length!==points.length && {locationPoints:remaining})})
  }
  function changeMode(mode:'address'|'online') {
    closePicker()
    if (mode==='online') offlinePoints.current = points
    onChange({online:mode==='online', locationPoints:mode==='online' ? [] : offlinePoints.current})
  }
  function focusAddress(index:number) {
    requestAnimationFrame(()=>inputs.current[index]?.focus())
  }
  return <section className="bl-section mvp-sheet mvp-locations" id="promo-locations" aria-labelledby="promo-locations-heading">
    <div className="mvp-locations-head">
      <h2 className="bl-h4" id="promo-locations-heading">Точки продаж</h2>
      <div className="mvp-audience-mode mvp-location-mode">
        <ChoiceChips label="Где действует предложение" options={['address','online'] as const}
          value={t.online?'online':'address'} onChange={changeMode}
          labelFor={mode=>mode==='online'?'Только онлайн':'По адресам'}/>
      </div>
    </div>
    {t.online && children}
    {!t.online && <>
      {addresses.map((address,i)=>{
        const error = showErrors && errors[i]
        const saved = points.find(point=>normalizeOfferAddress(point.address)===normalizeOfferAddress(address))
        const canMap = !!address.trim() && !errors[i]
        const open = active===i && canMap
        const mapLabel = saved ? 'Уточнить на карте' : 'Указать на карте'
        const Pin = saved ? MapPinCheck : MapPin
        return <div className={'bl-field'+(error?' is-error':'')} key={i}>
          <div className="mvp-address">
            <OfferAddressInput id={i===firstInvalid?'promo-addresses':'promo-point-'+String(i)}
              inputRef={element=>{inputs.current[i]=element}} address={address} index={i}
              errorId={error?'promo-point-error-'+String(i):undefined}
              onChange={value=> { changeAddresses(addresses.map((a,index)=>index===i?value:a),address,i); }}/>
            {canMap && <button type="button" className="mvp-address-map" title={mapLabel}
              ref={open ? toggle : undefined} aria-expanded={open} aria-controls={open ? pickerId : undefined}
              aria-label={mapLabel+' — '+address.trim()} onClick={()=> { if (open) closePicker(); else setActive(i) }}>
              <Pin size={18} aria-hidden="true"/><span>На карте</span>
            </button>}
            {addresses.length>1 && <button type="button" className="bl-icon-btn" aria-label={'Удалить точку '+String(i+1)}
              onClick={()=>{
                changeAddresses(addresses.filter((_,index)=>index!==i),address,i)
                focusAddress(Math.min(i,addresses.length-2))
              }}><X size={18} aria-hidden="true"/></button>}
          </div>
          {error && <span id={'promo-point-error-'+String(i)} className="bl-field__caption">{error}</span>}
          {open && <LocationPicker key={address} address={address.trim()} saved={saved} id={pickerId}
            onClose={()=> { closePicker(true); }} onSave={point=>{
              const locationPoints = otherPoints(address)
              if (point) locationPoints.push({address:address.trim(),...point})
              onChange({locationPoints})
              closePicker(true)
            }}/>}
        </div>
      })}
      {canAdd ? <button type="button" className="mvp-requisite-link mvp-add-point" onClick={()=>{
        closePicker()
        onChange({addresses:[...addresses,'']})
        focusAddress(addresses.length)
      }}><Plus size={17} aria-hidden="true"/>Добавить точку</button> : <span className="bl-caption" role="status">Можно указать до 10 точек продаж.</span>}
    </>}
  </section>
}

function AudienceIllustration({online}:{online:boolean}) {
  const id=useId()
  const people=online ? [[30,56],[117,30],[97,79]] : [[33,32],[116,25],[104,75]]
  return <svg className="mvp-reach-art" aria-hidden="true" viewBox="0 0 148 96" fill="none">
    <defs>
      <clipPath id={id}>
        {online ? <circle cx="74" cy="48" r="42"/> :
          <path d="M7 28 50 8l47 11 43-10-6 57-42 22-45-10L3 90Z"/>}
      </clipPath>
    </defs>
    <g clipPath={'url(#'+id+')'}>
      <rect width="148" height="96" fill="currentColor" opacity=".08"/>
      {online ? <g stroke="currentColor" strokeOpacity=".26" strokeWidth="1.2">
        <ellipse cx="74" cy="48" rx="24" ry="42"/>
        <path d="M74 6v84M32 48h84M32 21q42 17 84 0M32 75q42-17 84 0"/>
      </g> : <>
        <path d="M0 48 44 35l42 19 62-20M25 0l-3 43 21 22-9 31M82 0 64 45 80 95M115 0l-11 43 37 36M0 74l73-12 78 8"
          stroke="var(--crm-paper)" strokeWidth="5"/>
        <path d="M50 8 47 78l45 10 5-69Z" fill="currentColor" opacity=".045"/>
        <ellipse cx="74" cy="59" rx="38" ry="21" fill="#ffc800" fillOpacity=".25" stroke="#d79c00" strokeDasharray="3 3"/>
      </>}
    </g>
    {online && <path d="M30 56Q45 12 117 30Q136 62 97 79Q54 92 30 56Z" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 4" opacity=".65"/>}
    <ellipse cx="74" cy="61" rx="11" ry="3.5" fill="#191c22" opacity=".16"/>
    <path d="M74 62c-5-5-19-18-19-29a19 19 0 1 1 38 0c0 11-14 24-19 29Z" fill="#ffca05" stroke="#24272c" strokeWidth="2"/>
    <circle cx="74" cy="33" r="8" fill="#202227"/>
    {people.map(([x,y])=><g key={x} transform={'translate('+String(x)+' '+String(y)+')'}>
      <circle r="11" fill="#22252b" stroke="white" strokeWidth="2"/>
      <circle cy="-2.8" r="3" fill="#ffcf24"/>
      <path d="M-5 5a5 4 0 0 1 10 0Z" fill="#ffcf24"/>
    </g>)}
  </svg>
}

const filterTitles={gender:'Пол',age:'Возраст',income:'Доход',moment:'Когда'}
const places=['Рядом с точками','В городе','По всей России']
const capitalize=(text:string)=>text.charAt(0).toUpperCase()+text.slice(1)

export function MvpAudience({ value:t, onChange, showErrors=false, outdated=false }:TargetingProps & {outdated?:boolean}) {
  const manual = modeOf(t) === 'manual'
  const [cityTouched,setCityTouched]=useState(false)
  const errors=targetingErrors(t)
  const city=t.city ?? '', wishes=t.wishes ?? ''
  const cityError=(showErrors || cityTouched || city.trim().length>audienceLimits.city) && errors.city
  const wishesError=errors.wishes
  return <section className="bl-section mvp-sheet mvp-audience" id="promo-audience" aria-labelledby="promo-audience-heading">
    <div className="mvp-audience-head">
      <h2 className="bl-h4" id="promo-audience-heading">Кому покажем предложение</h2>
      <div className="mvp-audience-mode">
        <ChoiceChips label="Настройка аудитории" options={['auto','manual'] as const} value={modeOf(t)}
          labelFor={v=>v==='auto' ? <><Sparkles size={17} aria-hidden="true"/>Автоматически</> : <><SlidersHorizontal size={17} aria-hidden="true"/>Вручную</>}
          onChange={mode=> { onChange({mode}); }}/>
      </div>
    </div>
    {outdated && <p className="bl-caption" role="alert">Часть настроек в черновике устарела. Проверьте аудиторию.</p>}
    {!manual ? <div className="mvp-reach" role="status" aria-atomic="true">
      <AudienceIllustration online={!!t.online}/>
      <div>
        <strong>{t.online?'По всей России':'Рядом с точками продаж'}</strong>
        <p>В любое время, без ограничений по полу, возрасту и доходу.</p>
        {!t.online && <p>Точный радиус показа не задан.</p>}
      </div>
    </div> : <div className="mvp-audience-fields">
      <ChoiceChips label="Где" options={t.online ? geo.choices.slice(1) : geo.choices} value={areaOf(t)}
        labelFor={option=>places[geo.choices.indexOf(option)]} onChange={area=> { onChange({area}); }}/>
      {areaOf(t)===geo.choices[0] && <p className="bl-caption">Точный радиус показа не задан.</p>}
      {areaOf(t)===geo.choices[1] && <label className={'bl-field mvp-audience-city'+(cityError?' is-error':'')}>
        <span className="bl-field__label" id="promo-city-label">Город показа</span>
        <input id="promo-city" className="bl-input" autoComplete="address-level2" placeholder="Например, Самара"
          value={city} aria-required="true" aria-invalid={!!cityError} aria-labelledby="promo-city-label"
          aria-describedby={cityError?'promo-city-error':undefined} onBlur={()=> { setCityTouched(true); }}
          onChange={e=> { onChange({city:e.target.value}); }}/>
        {cityError && <span role="alert" id="promo-city-error" className="bl-field__caption">{cityError}</span>}
      </label>}
      {filters.map(({key, group})=><ChoiceChips key={key} label={filterTitles[key]} options={group.choices}
        value={t[key] ?? group.choices[0]} labelFor={option=>capitalize(key==='moment'?whenLabel(option):option)}
        onChange={value=> { onChange({[key]:value}); }}/>)}
      <label className={'bl-field mvp-audience-wishes'+(wishesError?' is-error':'')}>
        <span className="bl-field__label" id="promo-wishes-label">Пожелания к показу <span className="bl-caption">Необязательно</span></span>
        <span className="bl-caption" id="promo-wishes-hint">Менеджер увидит пожелания. Они не меняют выбранные настройки показа.</span>
        <textarea id="promo-wishes" className="bl-input" rows={2} value={wishes} placeholder="Например, по утрам в выходные"
          aria-labelledby="promo-wishes-label" aria-invalid={!!wishesError} aria-describedby={wishesError?'promo-wishes-error':'promo-wishes-hint promo-wishes-count'}
          onChange={e=> { onChange({wishes:e.target.value}); }}/>
        <span className="bl-field__caption">
          {wishesError && <span role="alert" id="promo-wishes-error">{wishesError}</span>}
          <span id="promo-wishes-count">{wishes.trim().length} / {audienceLimits.wishes}</span>
        </span>
      </label>
    </div>}
  </section>
}
