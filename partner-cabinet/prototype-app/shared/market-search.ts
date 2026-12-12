import { catalogFields, marketGroups } from './market-catalog.ts'
import type { MarketOffer } from './market.ts'

const aliases:Record<string,string> = {
  флаувау:'flowwow флау вау', яндекс:'yandex', sunlight:'санлайт', usmall:'юсмолл юсмол',
  афиша:'afisha', чиббис:'chibbis', сберздоровье:'сбер здоровье', '585gold':'585 голд', столото:'stoloto',
}
function normalize(value:string) {
  return value.normalize('NFKC').toLowerCase().replaceAll('ё','е').replace(/к[еэ]шб[еэ]к/g,'кешбэк')
    .replace(/(\d)[ \u00a0](?=\d{3}(?:\D|$))/g,'$1').replace(/₽/g,' руб ').replace(/%/g,' процент ')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim()
}
export function searchColumns(card:MarketOffer) {
  const f=catalogFields(card), source=card.source
  return [f.brand+' '+(aliases[normalize(f.brand)] ?? '')+' '+card.name, f.benefit+' '+f.condition+' '+card.offer.title,
    (marketGroups[f.group] ?? '')+' '+card.category, f.description, card.addresses.join(' '),
    [source?.validity,card.offer.until,...(source?.sections ?? []).map(s=>s.title+' '+(/^описание/i.test(s.title) ? '' : s.text)+' '+s.links.map(l=>l.name).join(' '))].join(' ')].map(normalize)
}
const stop=new Set('в и на за из с со от по у для или мне где найти хочу можно'.split(' '))
function prefix(word:string) {
  if (/^руб(?:л|$)/.test(word)) return 'руб'
  if (/^подар(ок|к)/.test(word)) return 'подар'
  if (word.length<5) return word
  const root=word.replace(/(?:иями|ями|ами|ого|ему|ому|ыми|ими|ая|ую|ые|ое|ой|ов|ам|ах|ям|ях|ом|ем|ы|и|а|я|у|е|ю)$/,'')
  return root.length>=4 ? root : word
}
export function searchWords(query:string) {
  return [...new Set(normalize(query).split(' ').filter(w=>w && !stop.has(w)).map(prefix))]
}
export function matchesWords(token:string,word:string) {
  return /^\d+$/.test(word) ? token===word : token.startsWith(word)
}
const related: Record<string,string[]> = {
  кофе:['капучино','латте','эспрессо'], обед:['ланч','столов','блюд','ресторан','пицц'],
  подарок:['подар','букет'], подар:['подар','букет'], цветы:['цвет','букет'], цвет:['цвет','букет'],
  поездк:['путешеств','страховк','отел'], поездки:['путешеств','страховк','отел'], фильм:['кино','сериал'],
  кешбэк:['кешбэк','баллами'], завтрак:['круассан','пекар'],
}
export const relatedSearchWords = (word:string) => [word,...(related[word] ?? [])]
export function demoRank(card:MarketOffer,words:string[],includeRelated=false,discovery=false) {
  if (!words.length) return 0
  const columns=searchColumns(card).slice(0,discovery ? 5 : 6).map(col=>col.split(' ')), weights=[16,9,5,3,3,1]
  let score=0
  for (const word of words) {
    const variants=includeRelated ? relatedSearchWords(word) : [word]
    const i=columns.findIndex(col=>col.some(t=>variants.some(v=>matchesWords(t,v))))
    if (i===-1) return 0
    score+=weights[i]
  }
  return score
}
export function searchReply(total:number) {
  return total ? 'Найдено предложений: '+String(total) : 'Совпадений нет. Попробуйте другой запрос.'
}

const latin = "qwertyuiop[]asdfghjkl;'zxcvbnm,."
const russian = 'йцукенгшщзхъфывапролджэячсмитьбю'
export function keyboardWords(query:string) {
  const lower=query.toLowerCase()
  const [from,to]=/[а-яё]/.test(lower) ? [russian,latin] : [latin,russian]
  return searchWords(Array.from(lower,ch=>from.includes(ch) ? to[from.indexOf(ch)] : ch).join(''))
}

// Accept one substitution, insertion, missing letter or swapped pair.
function nearSpelling(a:string,b:string) {
  if (Math.abs(a.length-b.length)>1) return false
  if (a.length>b.length) return nearSpelling(b,a)
  let i=0
  while (i<a.length && a[i]===b[i]) i++
  if (a.length!==b.length) return a.slice(i)===b.slice(i+1)
  if (a.slice(i+1)===b.slice(i+1)) return true
  return a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2)
}
export function spellingWord(word:string,vocabulary:Iterable<string>) {
  if (word.length<4 || /\d/.test(word)) return word
  for (const token of vocabulary) {
    if (token[0]!==word[0]) continue
    const root=prefix(token)
    if (nearSpelling(word,root)) return root
  }
  return word
}

// Разговорный запрос разбирается одинаково для обоих источников каталога.
// Без валюты сумма допустима в конце реплики. Даты и расстояния остаются поисковым текстом.
const budgetPhrase = /(?:не\s+дороже|до|за\s+максимум)\s+(\d+(?:[ \u00a0\u202f]\d{3})*)(?:\s*(?:₽|руб[а-я]*|р\.)\s*(?=$|[\s,.!?])|(?=\s*[.!?]?$))/iu
const nearbyPhrase = /(?:^|\s)(?:поближе|поблизости|рядом(?:\s+со\s+мной)?)(?=$|[\s,.!?])/iu
const filler = new Set(('я мы вы хочу хотим можно ли мне нам где что какой какие какая есть дают дает найди найдите найти ищу подбери подберите подобрать '+
  'покажи покажите покажешь предложи предложите посоветуй пожалуйста только ещё еще дешевле недорого подешевле недорогой недорогую выгодно').split(' '))
export function marketQuestion(text:string) {
  const match=budgetPhrase.exec(text)
  const nearby=nearbyPhrase.test(text)
  const content=text.replace(budgetPhrase,' ').replace(nearbyPhrase,' ')
    .replace(/(?:^|\s)скидк[ауи]\s+на\s+/iu,' ')
    .replace(/(?:^|\s)(?:недорог\S*\s+)?(?:пообедать|поесть|поужинать)(?=$|[\s,.!?])/iu,' обед ')
    .replace(/(?:^|\s)позавтракать(?=$|[\s,.!?])/iu,' завтрак ')
    .replace(/[,.!?]/g,' ').split(/\s+/).filter(word=>word && !filler.has(word.toLowerCase())).join(' ')
  const discovery=normalize(content)!==normalize(text)
  return {topic:content, maximum:match ? Number(match[1].replace(/\s/g,'')) : undefined, nearby, discovery}
}
export function refineMarketQuestion(previous:string, text:string) {
  const next=marketQuestion(text), last=marketQuestion(previous)
  if (searchWords(next.topic).length || (!next.nearby && next.maximum===undefined)) return text
  const budget=next.maximum ?? last.maximum
  return [last.topic, (last.nearby || next.nearby) && 'рядом', budget!==undefined && 'до '+String(budget)+' ₽'].filter(Boolean).join(' ')
}
export function offerBudgetValue(card:MarketOffer) {
  const {benefit,condition}=catalogFields(card)
  const text=[condition,card.offer.title].join(' ').replace(/[\u00a0\u202f]/g,' ')
  const explicit=/(?:^|\s)(?:за|(?:заказ[а-я]*|покупк[а-я]*)\s+от)\s+(\d+(?: \d{3})*)\s*(?:₽|руб)/iu.exec(text)
  if (explicit) return Number(explicit[1].replace(/\s/g,''))
  if (/бонус|балл|к[еэ]шб[еэ]к|скидк|на баланс|дарим|заработ/iu.test(text+' '+benefit)) return undefined
  const price=/^(\d+(?:[ \u00a0\u202f]\d{3})*)\s*(?:₽|руб[а-я]*)$/iu.exec(benefit.trim())
  if (price) return Number(price[1].replace(/\s/g,''))
  return /^бесплатн(?:о|ый кофе)$/iu.test(benefit.trim()) ? 0 : undefined
}
