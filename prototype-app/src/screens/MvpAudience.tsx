import { useId, useRef, useState } from 'react'
import { MapPin, Plus, SlidersHorizontal, Sparkles, X } from 'lucide-react'
import { normalizeOfferAddress } from '../../shared/offer-location'
import { addressError, areaOf, filters, geo, modeOf, targetingErrors, whenLabel, type MvpTargeting } from '../../shared/mvp-promo'
import { Check } from '../ui'
import { ChoiceChips } from './ChoiceChips'
import { OfferGeoMap, type GeoMapPoint } from './OfferGeoMap'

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
      {saved && <button className="bl-btn bl-btn--s" type="button" onClick={()=>onSave(null)}>Сбросить точку</button>}
      <button className="bl-btn bl-btn--s bl-btn--ghost" type="button" onClick={onClose}>Отмена</button>
    </div>
  </section>
}

export function OfferLocations({ value: t, onChange, showErrors=false }: TargetingProps) {
  const addresses = t.addresses?.length ? t.addresses : ['']
  const firstInvalid=addresses.findIndex((_,i)=>addressError(addresses,i))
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
  return <section className="bl-section mvp-sheet">
      <fieldset className="mvp-group mvp-targeting" tabIndex={-1} id="promo-locations">
        <legend className="bl-h4">точки продаж</legend>
        <Check label="Работаю только онлайн" checked={!!t.online} onChange={online => {
          closePicker()
          onChange(online ? {online,locationPoints:[]} : {online})
        }}/>
        {!t.online && <>
          {addresses.map((address, i) => {
            const invalid = addressError(addresses, i)
            const error = showErrors && invalid
            const saved = points.find(point=>normalizeOfferAddress(point.address)===normalizeOfferAddress(address))
            const open = active===i && !invalid
            return <div key={i}>
              <div className="mvp-address">
                <label className={'bl-field' + (error ? ' is-error' : '')}><span className="bl-field__label" id={'promo-point-label-'+i}>Адрес точки {i + 1}</span>
                  <input className="bl-input" id={i===firstInvalid?'promo-addresses':'promo-point-'+i} value={address} aria-invalid={!!error}
                    aria-labelledby={'promo-point-label-'+i} aria-describedby={error?'promo-point-error-'+i:undefined} maxLength={200} placeholder="Город, улица, дом"
                    onChange={e => changeAddresses(addresses.map((a, index) => index === i ? e.target.value : a),address,i)}/>
                  {error && <span id={'promo-point-error-'+i} className="bl-field__caption">{error}</span>}
                </label>
                {addresses.length > 1 && <button type="button" className="bl-icon-btn" aria-label={'Удалить точку ' + (i + 1)}
                  onClick={()=>changeAddresses(addresses.filter((_,index)=>index!==i),address,i)}><X size={18}/></button>}
              </div>
              {!invalid && <button type="button" className="bl-btn bl-btn--s bl-btn--ghost mvp-address-map"
                ref={open ? toggle : undefined} aria-expanded={open} aria-controls={open ? pickerId : undefined}
                onClick={()=>open ? closePicker() : setActive(i)}>
                <MapPin size={16} aria-hidden="true"/>{saved ? 'Уточнить на карте' : 'Указать на карте'}
              </button>}
              {open && <LocationPicker key={address} address={address.trim()} saved={saved} id={pickerId}
                onClose={()=>closePicker(true)} onSave={point=>{
                  const locationPoints = otherPoints(address)
                  if (point) locationPoints.push({address:address.trim(),...point})
                  onChange({locationPoints})
                  closePicker(true)
                }}/>}
            </div>
          })}
          {addresses.length < 10 && <button type="button" className="bl-btn mvp-add-point" onClick={() => {
            onChange({ addresses: [...addresses, ''] })
            requestAnimationFrame(()=>document.getElementById('promo-point-label-'+addresses.length)?.parentElement?.querySelector('input')?.focus())
          }}><Plus size={16}/>Добавить точку</button>}
        </>}
      </fieldset>
    </section>
}

export function MvpAudience({ value:t, onChange, showErrors=false }:TargetingProps) {
  const manual = modeOf(t) === 'manual'
  const cityError = showErrors && targetingErrors(t).city
  return <section className="bl-section mvp-sheet">
      <fieldset className="mvp-group mvp-targeting">
        <legend className="bl-h4" id="promo-audience-heading" tabIndex={-1}>кому показать предложение</legend>
        <div className="mvp-audience-mode">
          <ChoiceChips label="Настройка аудитории" options={['auto', 'manual'] as const} value={modeOf(t)}
            labelFor={v => v === 'auto' ? <><Sparkles size={18} aria-hidden="true"/>Автоматически</> : <><SlidersHorizontal size={18} aria-hidden="true"/>Вручную</>}
            onChange={mode => onChange({ mode })}/>
        </div>
        {manual ? <>
          <ChoiceChips label="География показа" options={t.online ? geo.choices.slice(1) : geo.choices} value={areaOf(t)} onChange={area => onChange({ area })}/>
          {areaOf(t) === geo.choices[1] && <label className={'bl-field' + (cityError ? ' is-error' : '')}><span className="bl-field__label" id="promo-city-label">Город показа</span>
            <input className="bl-input" id="promo-city" value={t.city ?? ''} autoComplete="address-level2" maxLength={80} aria-invalid={!!cityError} aria-labelledby="promo-city-label" aria-describedby={cityError?'promo-city-error':undefined} onChange={e => onChange({ city: e.target.value })}/>
            {cityError && <span id="promo-city-error" className="bl-field__caption">{cityError}</span>}</label>}
          {filters.map(({key, group}) => <ChoiceChips key={key} label={key === 'moment' ? 'Когда показать' : group.title} options={group.choices} value={t[key] ?? group.choices[0]}
            labelFor={key === 'moment' ? whenLabel : undefined}
            onChange={v => onChange({ [key]: v })}/>)}
          <label className="bl-field"><span className="bl-field__label">Что ещё учесть при показе? (необязательно)</span>
            <textarea className="bl-input" rows={2} maxLength={400} value={t.wishes ?? ''} onChange={e => onChange({ wishes: e.target.value })}/></label>
        </> : <p className="bl-caption">{t.online ? 'Покажем по всей России' : 'Покажем рядом с вашими точками'}. Время показа, пол, возраст и доход не ограничены.</p>}
      </fieldset>
    </section>
}
