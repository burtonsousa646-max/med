import { responseJson } from './test-response.ts'
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { beelineOffers, activeBeelineOffers, benefitText } from '../shared/beeline-benefits.ts'
import { promoDay } from '../shared/mvp-promo.ts'
import type { operations } from '../src/api.gen.ts'
import type { MarketOffer } from '../shared/market.ts'
type MarketList = operations['listMarketOffers']['responses'][200]['content']['application/json']
type MarketSearch = operations['searchMarketOffers']['responses'][200]['content']['application/json']

process.env.DB_PATH = ':memory:'
process.env.ANTHROPIC_API_KEY = ''
const { market } = await import('./market.ts')
const { db } = await import('./db.ts')
after(() => { db.close() })

void test('snapshot keeps unique source IDs, original banners, conditions and safe links without invented codes', () => {
  assert.equal(beelineOffers.length,15)
  assert.equal(new Set(beelineOffers.map(o=>o.id)).size,beelineOffers.length)
  for (const o of beelineOffers) {
    assert.ok(existsSync(new URL('../public'+o.image,import.meta.url)))
    assert.equal(o.offer.layout,'artwork')
    assert.equal(o.offer.promo,'')
    assert.equal(o.website,'')
    assert.match(o.source!.url,/^https:\/\/moskva\.beeline\.ru\/customers\/products\/services\/benefits\/offer\?id=\d+$/)
    assert.ok(o.source!.sections.length)
    for (const s of o.source!.sections) {
      assert.doesNotMatch(s.text,/<\/?(?:p|li|ul|ol|a)\b/)
      for (const link of s.links) assert.match(link.url,/^https:\/\//)
    }
  }
  assert.equal(benefitText('<ol><li>Первый &amp; второй</li><li>Третий</li></ol>\\n'),'• Первый & второй\n• Третий')
})

void test('explicit expired offer stays in the snapshot but disappears from feed, detail and search', async () => {
  const expired = beelineOffers.find(o=>o.id.endsWith('2781'))!
  assert.equal(expired.offer.until,'2025-12-31')
  assert.equal(activeBeelineOffers('2026-11-22').length,14)
  const feed = await responseJson<MarketList>(await market.request('/offers'))
  assert.ok(feed.items.length > 0)
  assert.equal(feed.items.some(o=>o.id===expired.id),false)
  assert.equal((await market.request('/offers/'+expired.id)).status,404)
  const search = await market.request('/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:'Флаувау'})})
  const results = (await responseJson<MarketSearch>(search)).items
  assert.ok(results.some(o=>o.offer.title.includes('Флаувау')))
  assert.equal(results.some(o=>o.id===expired.id),false)
})

void test('снятый «Апельсин» недоступен в каталоге, поиске и по прямой ссылке', async () => {
  const id = 'beef0000-0000-5000-8000-000000004311'
  const { items } = await responseJson<MarketList>(await market.request('/offers'))
  assert.ok(!items.some(offer => offer.id === id))
  const { searchMarket } = await import('./market-catalog.ts')
  assert.ok(!searchMarket('Апельсин', 0).items.some(offer => offer.id === id))
  assert.equal((await market.request('/offers/' + id)).status, 404)
})

void test('category, offset and offer detail use the same imported catalogue', async () => {
  const all = (await responseJson<MarketList>(await market.request('/offers'))).items
  const {items:health,categories} = await responseJson<MarketList>(await market.request('/offers?category=health'))
  assert.equal(categories.health,health.length)
  assert.equal(categories.shopping,all.filter(o=>o.group==='shopping').length)
  assert.equal(Object.values<number>(categories).reduce((sum,n)=>sum+n,0),all.length)
  assert.ok(health.length)
  assert.ok(health.every(o=>o.group==='health'))
  assert.deepEqual((await responseJson<MarketList>(await market.request('/offers?offset=1'))).items,all.slice(1))
  const card = all.find(o=>o.offer.title.includes('Флаувау'))
  assert.ok(card?.source)
  assert.deepEqual(await (await market.request('/offers/'+card.id)).json(),{...card,selectionCount:0})
  assert.ok(card.source.sections.some(s=>s.text.includes('2 500 ₽')))
  assert.ok(beelineOffers.some(o=>o.source!.sections.some(s=>s.links.length>0)))
})

void test('selection totals are per live offer and retries count once',async()=>{
  const cards = activeBeelineOffers(promoDay()).slice(0,2)
  const [first,second] = cards.map(card=>'/offers/'+card.id)
  const choose = (path:string,selectionKey:string) => market.request(path+'/selection',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({selectionKey}),
  })
  const key = randomUUID()
  const repeated = await Promise.all([choose(first,key),choose(first,key)])
  for (const result of repeated) assert.deepEqual(await result.json(),{selectionCount:1})
  assert.equal((await choose(first,'invalid')).status,400)
  assert.deepEqual(await (await choose(first,randomUUID())).json(),{selectionCount:2})
  assert.equal((await responseJson<MarketOffer>(await market.request(first))).selectionCount,2)
  assert.equal((await responseJson<MarketOffer>(await market.request(second))).selectionCount,0)
  assert.deepEqual(await (await choose(second,key)).json(),{selectionCount:1})
  const expired = beelineOffers.find(o=>o.id.endsWith('2781'))!
  assert.equal((await choose('/offers/'+expired.id,key)).status,404)
  assert.equal((await choose('/offers/missing',key)).status,404)
})

void test('full text finds words across fields, amounts, aliases, misspellings and keyboard layouts',async()=>{
  const {searchMarket}=await import('./market-catalog.ts')
  for(const q of ['цветы 2 500 ₽','Flowwow','флаувуа','флаувау самовывозом']) {
    assert.equal(searchMarket(q,0).items[0]?.catalog?.brand,'Флаувау',q)
  }
  assert.equal(searchMarket('zyltrc',0).items[0]?.catalog?.brand,'Яндекс')
  for(const q of ['несуществующийастероид','OR (**)','...']) assert.equal(searchMarket(q,0).total,0)
})

void test('разговорный подбор использует опубликованные условия, сохраняет тему и отличает цену от скидки',async()=>{
  const {searchMarket}=await import('./market-catalog.ts')
  const {marketQuestion,offerBudgetValue,refineMarketQuestion}=await import('../shared/market-search.ts')
  const flowers=searchMarket('Подбери цветы',0)
  assert.ok(flowers.items.some(offer=>offer.catalog?.brand==='Флаувау'))
  assert.ok(!flowers.items.some(offer=>offer.catalog?.brand==='Чиббис'), 'Магазины цветов упомянуты только в исключениях акции')
  const query=refineMarketQuestion('Подбери цветы','не дороже 300 рублей')
  assert.equal(marketQuestion(query).maximum,300)
  assert.match(marketQuestion(query).topic,/цветы/)
  assert.equal(searchMarket(query,0).items.some(offer=>offer.catalog?.brand==='Флаувау'),false)
  assert.equal(marketQuestion('действует до 31 декабря').maximum,undefined)
  assert.equal(marketQuestion('скидка до 50%').maximum,undefined)
  const base=beelineOffers[0]
  assert.equal(offerBudgetValue({...base,catalog:{brand:'Кафе',benefit:'−500 ₽',condition:'Скидка на заказ'}}),undefined)
  assert.equal(offerBudgetValue({...base,catalog:{brand:'Кафе',benefit:'Завтрак',condition:'Кофе и круассан за 199 ₽'}}),199)
})

void test('search includes the whole catalogue, paginates without duplicates and processes withdrawals',async()=>{
  const {searchMarket}=await import('./market-catalog.ts')
  const insert=db.prepare('insert into market_imports values(?,?,?,?)')
  for(let i=0;i<76;i++) {
    const id=`fulltext-test-${i}`
    insert.run(id,i,'',JSON.stringify({...beelineOffers[0],id,catalog:{brand:'Студия линогравюры',benefit:`Урок ${i}`}}))
  }
  const first=searchMarket('линогравюра',0), second=searchMarket('линогравюра',48)
  assert.equal(first.total,76);assert.equal(first.items.length,48);assert.equal(first.more,true)
  assert.equal(second.total,76);assert.equal(second.more,false)
  assert.equal(new Set([...first.items,...second.items].map(x=>x.id)).size,76)
  db.prepare("update market_imports set published_at=null where public_id like 'fulltext-test-%'").run()
  assert.equal(searchMarket('линогравюра',0).total,0)
})
