import { analytics } from '../analytics'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowLeft, Heart, HeartCrack, Plus } from 'lucide-react'
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { Link } from 'react-router'
import { marketOfferPath, type MarketOffer } from '../../shared/market'
import { marketArtworkUrl } from '../../shared/beeline-benefits'
import { priceText, summaryFor } from './BenefitCard'
import { useOfferExposure } from './OfferExposure'
import './market-preferences.css'

const bubbles = [
  {key:'food', label:'еда', x:68, y:69, r:68, pattern:/еда|ресторан|завтрак|обед|пицц|блюд/i},
  {key:'grocery', label:'продукты', x:197, y:57, r:57, pattern:/продукт|супермаркет|пят[её]роч|перекр[её]сток/i},
  {key:'coffee', label:'кофе', x:298, y:108, r:50, pattern:/кофе|капучино|латте|эспрессо/i},
  {key:'cinema', label:'кино и сериалы', x:67, y:208, r:66, pattern:/кино|сериал|фильм|okko|ivi/i},
  {key:'subscriptions', label:'подписки', x:180, y:166, r:48, pattern:/подписк|премиум|premium/i},
  {key:'music', label:'музыка', x:278, y:214, r:52, pattern:/музык|мелоди|песн|трек/i},
  {key:'travel', label:'путешествия', x:179, y:282, r:63, pattern:/путешеств|туризм|поездк|авиабилет/i},
  {key:'hotels', label:'отели', x:289, y:317, r:46, pattern:/отел|гостиниц/i},
  {key:'beauty', label:'красота', x:61, y:341, r:61, pattern:/косметик|красот|маникюр|салон/i},
  {key:'books', label:'книги и учёба', x:185, y:402, r:50, pattern:/книг|чит[а-я]*город|уч[её]б|обучен/i},
  {key:'delivery', label:'доставка', x:288, y:417, r:48, pattern:/доставк/i},
  {key:'games', label:'игры', x:90, y:459, r:55, pattern:/игров|игр[аыуе]|гейм/i},
]

export const marketInterestLabels:Record<string,string> = Object.fromEntries(bubbles.map(({key,label})=>[key,label]))

export function matchesMarketInterest(offer:MarketOffer, keys:string[]) {
  if (!keys.length) return false
  const {brand,benefit,condition}=summaryFor(offer)
  const copy=[brand,benefit,condition,offer.offer.title,offer.category].join(' ')
  return bubbles.some(interest=>keys.includes(interest.key) && (offer.group===interest.key || interest.pattern.test(copy)))
}

type Preferences = {seenInterests:boolean; interests:string[]; brands:string[];brandCursor:string}
const emptyPreferences:Preferences={seenInterests:false,interests:[],brands:[],brandCursor:''}
const uniqueText=(value:unknown):string[]=>Array.isArray(value) ? [...new Set(value.filter((entry):entry is string=>typeof entry==='string' && !!entry.trim()))] : []

function readPreferences(key:string) {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) || 'null')
    if (!value || typeof value !== 'object') return undefined
    const raw = value as Record<string, unknown>
    return {seenInterests:raw.seenInterests===true,interests:uniqueText(raw.interests).filter(id=>Object.hasOwn(marketInterestLabels,id)),
      brands:uniqueText(raw.brands),brandCursor:typeof raw.brandCursor==='string' ? raw.brandCursor : ''}
  } catch { return undefined }
}

export function useMarketPreferences(source:'main'|'demo') {
  const key='market-preferences-v1/'+source
  const [prefs,setPrefs]=useState<Preferences>(()=>readPreferences(key) ?? emptyPreferences)
  useEffect(()=>{
    function sync(event:StorageEvent) {
      if (event.key===key || event.key===null) setPrefs(readPreferences(key) ?? emptyPreferences)
    }
    window.addEventListener('storage',sync)
    return ()=> { window.removeEventListener('storage',sync); }
  },[key])
  function save(patch:Partial<Preferences>) {
    const next={...(readPreferences(key) ?? prefs), ...patch}
    setPrefs(next)
    try { localStorage.setItem(key,JSON.stringify(next)) } catch { /* Выбор остаётся доступен в этом сеансе. */ }
  }
  return {...prefs, saveInterests:(interests:string[])=> { save({seenInterests:true,interests}); },saveBrands:(brands:string[],brandCursor:string)=> { save({brands,brandCursor}); }}
}

type Prefs=ReturnType<typeof useMarketPreferences>
type View='interests'|'brands'|null

// Увеличившиеся круги мягко раздвигают соседей, сохраняя исходную композицию.
function layoutBubbles(selected:string[], extraHeight=0):{points:(typeof bubbles)[number][];height:number} {
  const width=348, height=514+selected.length*9+extraHeight
  const points=bubbles.map(b=>({...b,y:b.y*height/514,r:b.r*(selected.includes(b.key)?1.16:1)}))
  for (let pass=0;pass<70;pass++) {
    for (let i=0;i<points.length;i++) {
      const a=points[i]
      for (let j=i+1;j<points.length;j++) {
        const b=points[j], dx=b.x-a.x, dy=b.y-a.y
        const length=Math.hypot(dx,dy) || 1
        const push=(a.r+b.r+3-length)/2
        if (push<=0) continue
        a.x-=dx*push/length; a.y-=dy*push/length
        b.x+=dx*push/length; b.y+=dy*push/length
      }
    }
    for (const point of points) {
      point.x=Math.max(point.r,Math.min(width-point.r,point.x))
      point.y=Math.max(point.r,Math.min(height-point.r,point.y))
    }
  }
  const overlaps=points.some((a,i)=>points.slice(i+1).some(b=>Math.hypot(a.x-b.x,a.y-b.y)<a.r+b.r))
  if (overlaps && extraHeight<216) return layoutBubbles(selected,extraHeight+18)
  return {points,height}
}

function Panel({title,onBack,onSkip,children}:{title:string;onBack:()=>void;onSkip?:()=>void;children:ReactNode}) {
  const host=useRef<HTMLDialogElement>(null)
  useLayoutEffect(()=>{
    const dialog=host.current
    if (!dialog) return
    const previouslyFocused=document.activeElement
    dialog.showModal()
    dialog.querySelector<HTMLElement>('[data-pref-title]')?.focus({preventScroll:true})
    return ()=>{
      dialog.close()
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) previouslyFocused.focus({preventScroll:true})
    }
  },[])
  return <dialog ref={host} className="mpref-dialog ym-hide-content" aria-label={title} onCancel={event=>{event.preventDefault();onBack()}}>
    <div className="mpref-screen">
      <header className="mpref-toolbar">
        <button type="button" className="mpref-glass" onClick={onBack} aria-label="назад"><ArrowLeft size={20} aria-hidden="true"/></button>
        {onSkip && <button type="button" className="mpref-glass" onClick={onSkip}>пропустить</button>}
      </header>
      {children}
    </div>
  </dialog>
}

function InterestPicker({prefs,onClose}:{prefs:Prefs;onClose:()=>void}) {
  const [selected,setSelected]=useState(prefs.interests)
  const {points,height}=useMemo(()=>layoutBubbles(selected),[selected])
  function finish(keys:string[]) { prefs.saveInterests(keys);onClose() }
  return <Panel title="что вам интересно?" onBack={()=> { finish(prefs.interests); }} onSkip={()=> { finish(prefs.interests); }}>
    <h1 className="mpref-title" data-pref-title tabIndex={-1}>что вам интересно?</h1>
    <div className="mpref-interest-space">
      <div className="mpref-bubbles" style={{aspectRatio:`348 / ${height}`}} role="group" aria-label="интересы">
        {points.map(({key,label,x,y,r})=><button type="button" key={key} aria-pressed={selected.includes(key)}
          style={{left:`${x/348*100}%`,top:`${y/height*100}%`,width:`${r*2/348*100}%`}}
          onClick={()=> { setSelected(previous=>previous.includes(key) ? previous.filter(id=>id!==key) : [...previous,key]); }}>{label}</button>)}
      </div>
    </div>
    <button className="mpref-primary" type="button" onClick={()=> { finish(selected); analytics.event('market_preferences_save', { surface: 'interests' }); }}>готово</button>
  </Panel>
}

const plurals=new Intl.PluralRules('ru')
function plural(n:number,forms:[string,string,string]) {
  const form=plurals.select(n)
  return form==='one'?forms[0]:form==='few'?forms[1]:forms[2]
}

function brandOffers(offers:MarketOffer[], interests:string[]=[]) {
  const sorted=[...offers].sort((a,b)=>{
    const score=(o:MarketOffer)=>Number(matchesMarketInterest(o,interests))*2+Number(Boolean(o.image))
    return score(b)-score(a)
  })
  const brands=new Map<string,MarketOffer>()
  for (const offer of sorted) {
    const name=summaryFor(offer).brand
    if (name && !brands.has(name)) brands.set(name,offer)
  }
  return brands
}

function nextBrandDeck(available:Map<string,MarketOffer>,cursor:string) {
  const names=[...available.keys()]
  const start=names.indexOf(cursor)+1
  return [...names.slice(start),...names.slice(0,start)].slice(0,5)
}

function BrandArt({offer,logo=false}:{offer:MarketOffer;logo?:boolean}) {
  const brand=summaryFor(offer).brand
  const url=logo && offer.logo || marketArtworkUrl(offer)
  const [failed,setFailed]=useState('')
  return url && failed!==url ? <img src={url} alt="" draggable={false} onError={()=> { setFailed(url); }}/>
    : <span className="mpref-initial" aria-hidden="true">{brand.trim().slice(0,1)}</span>
}

const brandColors=['#64335a','#014685','#47532e','#853528','#3d3281']
function cardStyle(brand:string) {
  const hash=Array.from(brand).reduce((sum,c)=>sum+c.charCodeAt(0),0)
  return {'--mpref-brand':brandColors[hash%brandColors.length]} as CSSProperties
}

function BrandChoice({offer,onChoice}:{offer:MarketOffer;onChoice:(liked:boolean)=>void}) {
  const {brand,benefit,condition}=summaryFor(offer)
  const x=useMotionValue(0)
  const rotate=useTransform(x,[-260,260],[-12,12])
  const reduced=useReducedMotion()
  const finishing=useRef(false)
  const animation=useRef<ReturnType<typeof animate<number>>|null>(null)
  useEffect(()=>()=>{animation.current?.stop()},[])
  function decide(liked:boolean,velocity=0) {
    if (finishing.current) return
    finishing.current=true
    animation.current?.stop()
    if (reduced) { onChoice(liked);return }
    animation.current=animate(x,(liked?1:-1)*Math.min(innerWidth,520),{type:'spring',stiffness:480,damping:42,velocity,
      onComplete:()=> { onChoice(liked); }})
  }
  return <>
    <motion.div className="mpref-card" style={{...cardStyle(brand),x,rotate:reduced?0:rotate}}
      drag="x" dragMomentum={false} onDragStart={()=>{animation.current?.stop();finishing.current=false}} onDragEnd={(_,info)=>{
        if (finishing.current) return
        const fling=Math.abs(info.velocity.x)>500 && Math.abs(info.offset.x)>18
        if (Math.abs(info.offset.x)>72 || fling) decide((fling?info.velocity.x:info.offset.x)>0,info.velocity.x)
        else { animation.current?.stop();animation.current=animate(x,0,{type:'spring',stiffness:520,damping:43,velocity:info.velocity.x}) }
      }}>
      <div className="mpref-creative"><BrandArt offer={offer}/></div>
      <div className="mpref-brand-copy"><span className="mpref-brand-name">{brand}</span><h2>{priceText(benefit)}</h2>
        {condition && <p>{priceText(condition)}</p>}</div>
    </motion.div>
    <button type="button" className="mpref-vote mpref-vote-no" aria-label="мимо" onClick={()=> { decide(false); }}><HeartCrack aria-hidden="true"/></button>
    <button type="button" className="mpref-vote mpref-vote-yes" aria-label="нравится" onClick={()=> { decide(true); }}><Heart aria-hidden="true"/></button>
  </>
}

function BrandPicker({offers,prefs,onClose}:{offers:MarketOffer[];prefs:Prefs;onClose:()=>void}) {
  const available=useMemo(()=>brandOffers(offers,prefs.interests),[offers,prefs.interests])
  // Состав колоды фиксируется для одного прохода; скрытый оффер исчезает при обновлении выдачи.
  const [names,setNames]=useState(()=>nextBrandDeck(available,prefs.brandCursor))
  const [answers,setAnswers]=useState<Record<string,boolean>>({})
  const [finished,setFinished]=useState(false)
  const nextFocus=useRef<string|null>(null)
  const deck=names.filter(name=>available.has(name))
  const index=deck.findIndex(name=>!Object.hasOwn(answers,name))
  function chosen(votes:Record<string,boolean>) {
    return [...new Set([...prefs.brands,...Object.keys(votes)])].filter(name=>
      available.has(name) && (votes[name] ?? prefs.brands.includes(name)))
  }
  const selected=chosen(answers)
  const currentName=deck[index]
  const currentOffer=available.get(currentName)
  const done=finished || !currentOffer
  const titleRef=useRef<HTMLHeadingElement>(null)
  const firstRender=useRef(true)
  useLayoutEffect(()=>{
    if (firstRender.current) { firstRender.current=false;return }
    titleRef.current?.focus({preventScroll:true})
  },[done])
  function finish(votes:Record<string,boolean>) {
    const lastVoted=deck.filter(name=>Object.hasOwn(votes,name)).at(-1)
    prefs.saveBrands(chosen(votes),lastVoted ?? prefs.brandCursor)
    if (lastVoted) analytics.event('market_preferences_save', { surface: 'brands' })
    setFinished(true)
  }
  function skip() {
    if (Object.keys(answers).length || selected.length) finish(answers)
    else onClose()
  }
  function restart() { setNames(nextBrandDeck(available,prefs.brandCursor));setAnswers({});setFinished(false) }
  const total=offers.filter(o=>selected.includes(summaryFor(o).brand)).length
  useLayoutEffect(()=>{
    if (done || !nextFocus.current) return
    const button=titleRef.current?.closest('dialog')?.querySelector<HTMLButtonElement>(nextFocus.current)
    button?.focus({preventScroll:true})
    nextFocus.current=null
  },[currentName,done])
  return <Panel title={done?'ваши бренды':'выберите своих любимчиков'} onBack={onClose} onSkip={done?undefined:skip}>
    {done ? <div className="mpref-results">
      <h1 ref={titleRef} data-pref-title tabIndex={-1}>{selected.length===0 ? 'ничего не приглянулось' :
        `${plurals.select(selected.length)==='one'?'ваш':'ваши'} ${selected.length} ${plural(selected.length,['бренд','бренда','брендов'])}`}</h1>
      <p>{selected.length ? `${total} ${plural(total,['предложение уже ждёт','предложения уже ждут','предложений уже ждут'])} — покажем их первыми` :
        'покажем всё подряд, а любимые бренды можно выбрать позже на витрине'}</p>
      <ul className="mpref-result-logos">{selected.map(name=>{
        const offer = available.get(name)
        return offer && <li key={name}><span><BrandArt offer={offer} logo/></span>{name}</li>
      })}</ul>
      <div className="mpref-result-actions">
        <button className="mpref-primary" type="button" onClick={onClose}>{selected.length?'смотреть выгоды':'к выгодам'}</button>
        <button className="mpref-secondary" type="button" onClick={restart}>пройти заново</button>
      </div>
    </div> : <>
      <div className="mpref-deck-title"><h1 data-pref-title ref={titleRef} tabIndex={-1}>выберите своих любимчиков</h1><p>покажем их выгоды первыми</p></div>
      <div className="mpref-deck-space">
        <div className="mpref-deck" aria-label="выбор бренда">
          {deck.slice(index+1,index+3).reverse().map(name=><div key={name} aria-hidden="true" className={`mpref-stack mpref-stack-${deck.indexOf(name)-index}`} style={cardStyle(name)}/>)}
          <BrandChoice key={currentName} offer={currentOffer} onChoice={liked=>{
            if (document.activeElement?.classList.contains('mpref-vote')) nextFocus.current=liked?'.mpref-vote-yes':'.mpref-vote-no'
            const next={...answers,[currentName]:liked}
            setAnswers(next)
            if (index===deck.length-1) finish(next)
          }}/>
        </div>
      </div>
      <div className="mpref-progress" aria-live="polite"><span aria-hidden="true">{index+1} из {deck.length}</span><span className="mpref-sr">{currentName}, {index+1} из {deck.length}</span></div>
    </>}
  </Panel>
}

export function MarketPreferencesPanel({view,offers,prefs,loading,error,onRetry,onClose}:{
  view:View;offers:MarketOffer[];prefs:Prefs;loading:boolean;error:boolean;onRetry:()=>void;onClose:()=>void
}) {
  if (view==='interests') return <InterestPicker prefs={prefs} onClose={onClose}/>
  if (view!=='brands') return null
  if (!loading && !error && offers.length) return <BrandPicker offers={offers} prefs={prefs} onClose={onClose}/>
  return <Panel title="ваши бренды" onBack={onClose}>
    <h1 className="mpref-title" data-pref-title tabIndex={-1}>ваши бренды</h1>
    {error ? <><p role="alert">не удалось загрузить бренды</p><button className="mpref-secondary" onClick={onRetry}>повторить</button></>
      : <p role="status">{loading?'загружаем бренды…':'пока нет предложений для выбора'}</p>}
  </Panel>
}

function ShelfOffer({offer,onNavigate}:{offer:MarketOffer;onNavigate?:(id:string)=>void}) {
  const {brand,benefit}=summaryFor(offer)
  const exposure=useOfferExposure(offer.id,!offer.source && !offer.id.startsWith('near-'))
  const id='market-brand-'+offer.id
  return <li><article ref={exposure.ref}><Link id={id} className="mpref-shelf-item" to={marketOfferPath(offer.id)+exposure.fragment}
    aria-label={brand+' — '+benefit} state={{fromCatalog:true, surface:'brands'}} onClick={event=>{
      exposure.click()
      if(event.button===0 && !event.altKey && !event.metaKey && !event.shiftKey && !event.ctrlKey) onNavigate?.(id)
    }} onAuxClick={event=>{if(event.button===1) exposure.click()}}>
    <span className="mpref-round-art"><BrandArt offer={offer} logo/></span><span className="mpref-shelf-benefit">{priceText(benefit)}</span>
    <span>{brand}</span>
  </Link></article></li>
}

export function MarketBrandShelf({offers,brands,onChoose,onNavigate}:{offers:MarketOffer[];brands:string[];onChoose:()=>void;onNavigate?:(id:string)=>void}) {
  const available=useMemo(()=>brandOffers(offers),[offers])
  if (!available.size) return null
  const liked = brands.flatMap(name=>{
    const offer = available.get(name)
    return offer ? [{name,offer}] : []
  })
  const examples = [...available.entries()].slice(0,3)
  return <section className="mpref-shelf" aria-labelledby="market-brands-title">
    <h2 id="market-brands-title">{liked.length?'ваши бренды':'выберите своих любимчиков'}</h2>
    <p>{liked.length?'выгоды тех, кого вы выбрали':'покажем их выгоды первыми'}</p>
    {liked.length ? <ul className="mpref-shelf-list">{liked.map(({name,offer})=><ShelfOffer key={name} offer={offer} onNavigate={onNavigate}/>)}
      <li><button type="button" className="mpref-shelf-item mpref-add" aria-label="добавить бренды" onClick={onChoose}>
        <span className="mpref-round-art"><Plus size={24}/></span><span>добавить</span>
      </button></li></ul>
    : <button type="button" className="mpref-fan" aria-label="выбрать любимые бренды" onClick={onChoose} data-count={examples.length}>
      {examples.map(([name,offer])=><span className="mpref-mini-card" key={name} style={cardStyle(name)} aria-hidden="true">
        <span>{name}</span><span className="mpref-mini-art"><BrandArt offer={offer}/></span></span>)}
    </button>}
  </section>
}
