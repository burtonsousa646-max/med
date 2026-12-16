import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, Search, X } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { useInfiniteQuery } from '@tanstack/react-query'
import type { operations } from '../api.gen'
import { analytics } from '../analytics'
import { marketOfferPath, type MarketOffer } from '../../shared/market'
import { marketArtworkUrl } from '../../shared/beeline-benefits'
import { demoRank, marketQuestion, offerBudgetValue, refineMarketQuestion, searchWords } from '../../shared/market-search'
import { matchesMarketInterest } from './MarketPreferences'
import { withinBudget } from './market-nearby'
import { partnerDemo } from './mvp-demo'
import { marketRequest } from './market-request'
import { priceText, summaryFor } from './BenefitCard'
import { useOfferExposure } from './OfferExposure'
import beegptLogo from '../../../design-system/assets/beegpt-logo.svg'
import beegptAvatar from '../../../design-system/assets/beegpt-avatar.svg'
import './market-discovery.css'

type SearchPage = operations['searchMarketOffers']['responses'][200]['content']['application/json']
const personalPrompts = {brands:'что нового у моих брендов?',interests:'что есть по моим интересам?'}
type PersonalScope = keyof typeof personalPrompts
type Turn = {text:string; query:string; personal?:PersonalScope; maximum?:number}
type AssistantProps = {open:boolean; category:string; radius:number; offers:MarketOffer[]; onClose:()=>void;
  brands:string[]; interests:string[]; starter:{text:string}|null; returnFocusId:string; loading:boolean; error:boolean; onRetry:()=>void}
function personalScope(text:string):PersonalScope|undefined {
  if (/(?:мо[а-яё]*|любим[а-яё]*)\s+бренд/iu.test(text)) return 'brands'
  if (/(?:мо[а-яё]*\s+интерес|по интересам)/iu.test(text)) return 'interests'
}

const launcherId='market-assistant-launch'
const dialogId='market-assistant-dialog'

function discoveryPrompts(offers:MarketOffer[],brands:string[],interests:string[]) {
  const personal=[...(brands.length ? [personalPrompts.brands] : []),...(interests.length ? [personalPrompts.interests] : [])]
  const examples=['Найди скидку на кофе','Где пообедать до 300 ₽','Подбери подарок','Что есть для поездки?','Где дают кешбэк?']
  const supported=examples.filter(prompt=>{
    const {topic,maximum}=marketQuestion(prompt)
    return offers.some(offer=>(maximum===undefined || (offerBudgetValue(offer) ?? Infinity)<=maximum)
      && demoRank(offer,searchWords(topic),true,true)>0)
  })
  return [...new Set([...personal,...supported,...offers.slice(0,3).map(offer=>summaryFor(offer).brand)])].slice(0,4)
}

const defaultHint='Бренд, товар или услуга'
export function MarketAssistantLauncher({onOpen,offers,brands,interests,suspended}:{onOpen:(draft?:string)=>void;
  offers:MarketOffer[];brands:string[];interests:string[];suspended:boolean}) {
  const node=useRef<HTMLButtonElement>(null)
  const [index,setIndex]=useState(0)
  const [hovered,setHovered]=useState(false)
  const [focused,setFocused]=useState(false)
  const hints=useMemo(()=>{
    const suggestions=discoveryPrompts(offers,brands,interests)
    return brands.length || interests.length ? [...suggestions,defaultHint] : [defaultHint,...suggestions]
  },[offers,brands,interests])
  const text=hints[index % hints.length]
  useEffect(()=>{
    const element=node.current
    if (!element || hints.length<2 || hovered || focused || suspended) return
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)')
    const supportsObserver = typeof window.IntersectionObserver === 'function'
    let visible = !supportsObserver
    let timer:number|undefined
    function update() {
      window.clearInterval(timer)
      if (!document.hidden && !motion.matches && visible)
        timer=window.setInterval(()=> { setIndex(i=>i+1); },5000)
    }
    const observer = supportsObserver ? new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;update()}) : undefined
    observer?.observe(element)
    update()
    document.addEventListener('visibilitychange',update)
    motion.addEventListener('change',update)
    return ()=>{
      window.clearInterval(timer)
      observer?.disconnect()
      document.removeEventListener('visibilitychange',update)
      motion.removeEventListener('change',update)
    }
  },[hints.length,hovered,focused,suspended])
  return <button id={launcherId} ref={node} className="market-assistant-launch" type="button" aria-haspopup="dialog"
    aria-controls={dialogId} aria-label="Бренд, товар или услуга · поиск с beeGPT" onFocus={()=> { setFocused(true); }} onBlur={()=> { setFocused(false); }}
    onPointerEnter={e=>{if(e.pointerType==='mouse')setHovered(true)}} onPointerLeave={()=> { setHovered(false); }}
    onClick={()=> { onOpen(text===defaultHint ? undefined : text); }}>
    <Search size={18} aria-hidden="true"/><span className="market-search-hint" aria-hidden="true">{text}</span>
    <img className="bl-beegpt-logo market-assistant-wordmark" src={beegptLogo} width="100" height="38" alt="beeGPT"/>
  </button>
}

function Match({offer,visible,onChoose}:{offer:MarketOffer;visible:boolean;onChoose:(link:HTMLAnchorElement)=>void}) {
  const {brand,benefit,condition}=summaryFor(offer)
  const exposure=useOfferExposure(offer.id,visible && !offer.source && !offer.id.startsWith('near-'))
  const image=offer.logo || marketArtworkUrl(offer)
  const [failed,setFailed]=useState('')
  return <li><article ref={exposure.ref}>
    <Link className="market-assistant-result" data-offer-id={offer.id} aria-label={'Подробнее: '+brand+' — '+benefit}
      to={marketOfferPath(offer.id)+exposure.fragment} state={{fromCatalog:true,fromAssistant:true}}
      onClick={event=>{
        exposure.click()
        if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onChoose(event.currentTarget)
      }} onAuxClick={event=>{if (event.button===1) exposure.click()}}>
      <span className="market-assistant-thumb" aria-hidden="true">{image && image!==failed
        ? <img src={image} alt="" onError={()=> { setFailed(image); }}/> : brand.slice(0,2).toUpperCase()}</span>
      <span className="market-assistant-result-text"><strong>{brand}</strong><span>{priceText(benefit)}</span>
        {condition && <small>{priceText(condition)}</small>}
      </span>
    </Link>
  </article></li>
}

function Answer({turn,open,category,radius,onChoose}:{turn:Turn;open:boolean;category:string;radius:number;onChoose:(link:HTMLAnchorElement)=>void}) {
  const [visible,setVisible]=useState(3)
  const {search}=useLocation()
  const nearbyParams=new URLSearchParams(search)
  nearbyParams.set('view',partnerDemo ? 'map' : 'nearby')
  const result=useInfiniteQuery({
    queryKey:['market-search',turn.query,category,radius], initialPageParam:0, enabled:open,
    queryFn:({signal,pageParam})=>marketRequest<SearchPage>('/search',signal,{query:turn.query,category,radius,offset:pageParam}),
    getNextPageParam:(last,_all,offset)=>last.more && last.items.length ? offset+last.items.length : undefined,
    retry:false, staleTime:15_000, refetchInterval:open ? 15_000 : false, refetchOnWindowFocus:false, gcTime:0,
  })
  const pages=result.data?.pages
  const items=pages?.flatMap(page=>page.items) ?? []
  const more=visible<items.length || result.hasNextPage
  const matches=useRef<HTMLUListElement>(null)
  const nextFocus=useRef<number|null>(null)
  useLayoutEffect(()=>{
    if (nextFocus.current===null) return
    const next=matches.current?.children[nextFocus.current]?.querySelector('a')
    if (next) { nextFocus.current=null;next.focus() }
  },[visible,items.length])
  async function loadMore() {
    if (visible>=items.length) {
      const next = await result.fetchNextPage()
      if (next.isFetchNextPageError || !next.data?.pages.at(-1)?.items.length) return
    }
    nextFocus.current=visible
    setVisible(visible+3)
    analytics.event('market_more', { surface: 'search' })
  }
  return <section className="market-assistant-turn">
    <p className="market-assistant-message is-query">{turn.text}</p>
    {result.isError && !result.isFetchNextPageError ? <div role="alert">
      <p className="market-assistant-message">{result.error.message}</p>
      <button className="market-assistant-more" onClick={()=>void result.refetch()}>Повторить поиск</button>
    </div> : <>
      <p className="market-assistant-message" role="status">{pages?.[0]?.reply ?? 'Ищу предложения…'}</p>
      {!!items.length && <ul className="market-assistant-matches" ref={matches}>{items.slice(0,visible).map(offer=>
        <Match key={offer.id} offer={offer} visible={open} onChoose={onChoose}/>)}</ul>}
      {more && <button className="market-assistant-more" disabled={result.isFetchingNextPage} onClick={()=>void loadMore()}>
        {result.isFetchNextPageError ? 'Повторить загрузку' : 'Показать ещё'}</button>}
      {marketQuestion(turn.query).nearby && <Link className="market-assistant-more" to={`/market/?${nearbyParams.toString()}`}>Открыть карту</Link>}
    </>}
  </section>
}

function PersonalAnswer({turn,open,offers,loading,error,onRetry,onChoose}:{turn:Turn;open:boolean;offers:MarketOffer[];
  loading:boolean;error:boolean;onRetry:()=>void;onChoose:(link:HTMLAnchorElement)=>void}) {
  const [limit,setLimit]=useState(3)
  const list=useRef<HTMLUListElement>(null)
  const focusIndex=useRef(0)
  useLayoutEffect(()=>{
    if (focusIndex.current) list.current?.children[focusIndex.current]?.querySelector('a')?.focus()
    focusIndex.current=0
  },[limit])
  const matches=offers.filter(o=>withinBudget(o,turn.maximum))
  const reply=matches.length ? (turn.personal==='brands' ? 'вот предложения ваших брендов' : 'вот что нашли по вашим интересам')
    : 'пока нет подходящих предложений в выбранном каталоге'
  return <section className="market-assistant-turn">
    <p className="market-assistant-message is-query">{turn.text}</p>
    {error ? <div role="alert"><p className="market-assistant-message">не удалось загрузить предложения</p>
      <button type="button" className="market-assistant-more" onClick={onRetry}>Повторить поиск</button></div>
      : loading ? <p className="market-assistant-message" role="status">Ищу предложения…</p> : <>
        <p className="market-assistant-message" role="status">{reply}</p>
        {!!matches.length && <ul className="market-assistant-matches" ref={list}>{matches.slice(0,limit).map(o=>
          <Match key={o.id} offer={o} visible={open} onChoose={onChoose}/>)}</ul>}
        {limit<matches.length && <button className="market-assistant-more" onClick={()=>{focusIndex.current=limit;setLimit(limit+3);analytics.event('market_more', { surface: 'personal' })}}>Показать ещё</button>}
      </>}
  </section>
}

function Conversation({open,category,radius,offers,onClose,brands,interests,starter,returnFocusId,loading,error,onRetry}:AssistantProps) {
  const [turns,setTurns]=useState<Turn[]>([])
  const [input,setInput]=useState('')
  const node=useRef<HTMLDialogElement>(null)
  const composer=useRef<HTMLInputElement>(null)
  const grip=useRef<HTMLButtonElement>(null)
  const history=useRef<HTMLDivElement>(null)
  const chat=useRef<HTMLDivElement>(null)
  const restoring=useRef<HTMLAnchorElement|null>(null)
  const drag=useRef<{x:number;y:number}|null>(null)
  const closedBySwipe=useRef(false)
  useLayoutEffect(()=>{
    const dialog=node.current
    if (!dialog) return
    if (!open) {
      if (dialog.open) { dialog.close(); if (!restoring.current) document.getElementById(returnFocusId)?.focus({preventScroll:true}) }
      return
    }
    if (!dialog.open) dialog.showModal()
    const previous=restoring.current
    const initial=matchMedia('(pointer:coarse) and (max-width:699px)').matches ? grip.current : composer.current
    const target=previous?.isConnected ? previous : initial
    target?.focus({preventScroll:true})
    restoring.current=null
  },[open,returnFocusId])
  useEffect(()=>{
    if (!open) return
    const viewport=window.visualViewport
    const dialog=node.current
    if (!viewport || !dialog) return
    function sync() {
      if (!viewport || !dialog) return
      if (viewport.scale!==1) {
        dialog.style.removeProperty('--assistant-visible-height')
        dialog.style.removeProperty('--assistant-keyboard-inset')
        return
      }
      dialog.style.setProperty('--assistant-visible-height',`${viewport.height}px`)
      dialog.style.setProperty('--assistant-keyboard-inset',`${Math.max(0,innerHeight-viewport.height-viewport.offsetTop)}px`)
    }
    sync()
    viewport.addEventListener('resize',sync)
    viewport.addEventListener('scroll',sync)
    return ()=>{viewport.removeEventListener('resize',sync);viewport.removeEventListener('scroll',sync)}
  },[open])
  useLayoutEffect(()=>{
    const region=chat.current, last=history.current?.lastElementChild
    if (region && last) region.scrollTop+=last.getBoundingClientRect().top-region.getBoundingClientRect().top-8
  },[turns.length])
  function submit(raw:string) {
    const text=raw.trim()
    if (!text) return
    setTurns(current=>{
      const last=current.at(-1)
      const {topic,maximum}=marketQuestion(text)
      const personal=personalScope(text) ?? (!topic && maximum!==undefined ? last?.personal : undefined)
      return [...current,{text,personal,maximum,query:personal ? '' : refineMarketQuestion(last?.query ?? '',text)}]
    })
    setInput('')
    analytics.event('market_search')
  }
  const consumed=useRef<AssistantProps['starter']>(null)
  useEffect(()=>{
    if (!open || !starter || consumed.current===starter) return
    consumed.current=starter
    setInput(starter.text)
  },[open,starter])
  const brandOffers=useMemo(()=>offers.filter(o=>brands.includes(summaryFor(o).brand)),[offers,brands])
  const interestOffers=useMemo(()=>offers.filter(o=>matchesMarketInterest(o,interests)),[offers,interests])
  function stopDrag() {
    node.current?.style.removeProperty('--assistant-drag')
    drag.current=null
  }
  const suggestions=useMemo(()=>discoveryPrompts(offers,brands,interests),[offers,brands,interests])
  return <dialog id={dialogId} ref={node} className="market-assistant-dialog ym-hide-content" aria-labelledby="market-assistant-title"
    onCancel={event=>{event.preventDefault();onClose()}}>
    <header className="market-assistant-head">
      <button type="button" ref={grip} className="market-assistant-grip" aria-label="Закрыть beeGPT" onClick={event=>{
          if (!closedBySwipe.current || event.detail===0) onClose()
          closedBySwipe.current=false
        }}
        onPointerDown={e=>{closedBySwipe.current=false;if(e.pointerType!=='mouse'){drag.current={x:e.clientX,y:e.clientY}; e.currentTarget.setPointerCapture(e.pointerId)}}}
        onPointerMove={e=>{if(drag.current) node.current?.style.setProperty('--assistant-drag',`${Math.max(0,e.clientY-drag.current.y)}px`)}}
        onPointerCancel={stopDrag} onPointerUp={e=>{
          const swiped=drag.current && e.clientY-drag.current.y>=48 && Math.abs(e.clientX-drag.current.x)<70
          stopDrag()
          if (swiped) { closedBySwipe.current=true;onClose() }
        }}><span aria-hidden="true"/></button>
      <img className="bl-beegpt-avatar" src={beegptAvatar} width="56" height="56" alt=""/>
      <div><h2 id="market-assistant-title">beeGPT</h2><p>ищу выгоду у партнёров билайна</p></div>
      <button className="market-assistant-close" aria-label="Закрыть beeGPT" type="button" onClick={onClose}><X size={20} aria-hidden="true"/></button>
    </header>
    <div className="market-assistant-chat" role="region" aria-label="Запросы и подборки" ref={chat} tabIndex={0}>
      <p className="market-assistant-message">найду предложения в каталоге партнёров билайна. что ищете?</p>
      <div ref={history} className="market-assistant-history">{turns.map((turn,i)=>
        turn.personal ? <PersonalAnswer key={i} turn={turn} open={open} offers={turn.personal==='brands' ? brandOffers : interestOffers}
          loading={loading} error={error} onRetry={onRetry} onChoose={link=>{restoring.current=link}}/> : <Answer key={i} turn={turn} open={open} category={category} radius={radius} onChoose={link=>{restoring.current=link}}/>)}</div>
    </div>
    <div className="market-assistant-footer">
      <div className="market-assistant-suggestions" role="group" aria-label="Примеры запросов">
        {suggestions.map(q=><button type="button" key={q} onClick={()=> { submit(q); }}>{q}</button>)}
      </div>
      <form className="market-assistant-form ym-disable-keys" role="search" aria-label="Поиск через beeGPT" onSubmit={e=>{e.preventDefault();submit(input)}}>
        <input ref={composer} className="ym-disable-keys" type="search" aria-label="Поиск предложений" placeholder="спросите про выгоду" autoComplete="off"
          maxLength={500} enterKeyHint="search" value={input} onChange={e=> { setInput(e.target.value); }}/>
        <button type="submit" className="market-assistant-send" aria-label="Найти предложения" disabled={!input.trim()}><ArrowUp size={19} aria-hidden="true"/></button>
      </form>
    </div>
  </dialog>
}

export function MarketAssistant(props:AssistantProps) {
  // У детальной страницы собственный URL. Её параметры не меняют открытый поисковый диалог.
  const [scope,setScope]=useState({category:props.category,radius:props.radius})
  if (props.open && (props.category!==scope.category || props.radius!==scope.radius)) {
    setScope({category:props.category,radius:props.radius})
  }
  return <Conversation key={`${scope.category}/${scope.radius}`} {...props} {...scope}/>
}
