import { promoDay, validCalendarDate, type Promo } from './mvp-promo.ts'

const months = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря']
const deadline = /(?<![\p{L}\d])(?:до|по|окончание(?: акции)?|срок действия(?: акции)?(?: до)?)\s*[:—–-]?\s*(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})(?:[./](\d{1,2})|\s+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря))(?:(?:[./]|\s+)(\d{4}|\d{2})(?:\s*г(?:ода|\.)?)?)?)(?![\p{L}\d]|[./]\d|:)/giu
const promoCode = /(?<![\p{L}\d])(?:по\s+|с\s+)?промо[- ]?код(?:у|ом)?[\s:«"“„–—-]+([a-zа-яё0-9]{4,20})(?![\p{L}\d_/-])[»"”]?/giu
const discount = /(?:скидк(?:а|и|у|ой)\s*[:–—−-]?|[−-])\s*(\d{1,2})\s*%|(?<![\d.,])(\d{1,2})\s*%\s*скидк[аиу]/gi
const unique = (values:string[]) => new Set(values).size===1 ? values[0] : undefined

function endDate(match:RegExpMatchArray, today:string) {
  const [,isoYear,isoMonth,isoDay,day,month,name='',year=''] = match
  const md = String(isoMonth || month || months.indexOf(name.toLowerCase())+1).padStart(2,'0')+'-'+(isoDay || day).padStart(2,'0')
  const fullYear = isoYear || (year.length===2 ? '20'+year : year) || Number(today.slice(0,4))+Number(md<today.slice(5))
  const value = String(fullYear)+'-'+md
  return validCalendarDate(value) ? value : ''
}

export function offerSignals(text:string) {
  const codes = [...text.matchAll(promoCode)].map(m=>m[1].toUpperCase())
    .filter(code=>!/^(ДЕЙСТВУЕТ|ДЕЙСТВИТЕЛЕН|ДЕЙСТВИЯ|МОЖНО|ТОЛЬКО|СКИДКА|ВВЕДИТЕ|ПОЛУЧИТЬ|ПРИМЕНЯЕТСЯ|ДОСТУПЕН)$/.test(code))
  const amounts = [...text.matchAll(discount)].filter(m=>!/(?:до|от)\s*$/i.test(text.slice(Math.max(0,m.index-8),m.index))).map(m=>m[1] || m[2])
  const off = unique(amounts)
  return {code:unique(codes),off:off && +off>0 && +off<=90 ? off : undefined}
}

type OfferSource = {name:string; subject:string; description:string; offerText?:string}
export function siteOfferText(site:OfferSource) {
  if(site.offerText?.trim())return site.offerText.trim()
  const subject=site.subject.trim()
  const description=site.description.trim()
  if(!description || description.startsWith(subject))return description || subject
  const offerHeading=/промо[- ]?код|\d\s*%|^(на|для|при|от)\s/i.test(subject)
  return offerHeading ? [subject,description].join('\n') : description
}

export function siteOfferFields(site:OfferSource, today=promoDay()):Partial<Promo> {
  const text = siteOfferText(site)
  const {code,off} = offerSignals(text)
  if(!code && !off && !site.offerText)return {}
  const till = unique([...text.matchAll(deadline)].map(m=>endDate(m,today)))
  const fields:Partial<Promo> = {...(code && {code}),...(off && {off}),...(till && {till})}
  // Не выводим код до нажатия «Показать промокод». Не делим длинную фразу посередине.
  if(!code && /промо[- ]?код/i.test(text))return fields
  let copy = text.replace(promoCode, (match, value:string)=>value.toUpperCase()===code?'':match)
  if(till)copy = copy.replace(deadline,'').replace(/(?:акция\s+|предложение\s+|скидка\s+)?действует\s*(?=[.!?]|\n|$)/gi,'')
  if(code)copy = copy.replace(new RegExp('(?<![\\p{L}\\d])'+code+'(?![\\p{L}\\d])','giu'),'')
  copy = copy.replace(/[ \t]+/g,' ').replace(/\s+([.,!?:])/g,'$1').replace(/^[.,:;\s–—-]+|[,;:\s–—-]+$/g,'').trim()
  if(off)copy = copy.replace(new RegExp('^скидка\\s*[:–—−-]?\\s*'+off+'\\s*%\\s*','i'),'').replace(/^[.,:;\s–—-]+/,'')
  copy = copy.replace(/\n[ \t]*[.!?]?(?:\n|$)/g,'\n').trim()
  const first = copy.split(/(?:[.!?](?=\s|$)|\n)/,1)[0].trim()
  const short = first && first.length<=60
  const cond = short ? first[0].toUpperCase()+first.slice(1) : off ? 'Скидка '+off+'%' : ''
  const terms = short ? copy.slice(first.length).replace(/^[.!?\s]+/,'') : copy
  return {...fields,...(cond && {cond}),...(terms && {terms})}
}
