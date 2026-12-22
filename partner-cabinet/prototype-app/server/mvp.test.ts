import { after, test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import type { MvpSession, Promo, Receipt } from '../shared/mvp-promo.ts'
import type { components, operations } from '../src/api.gen.ts'
import type { DraftSummary, SavedPartnerDraft } from '../shared/partner-campaign-draft.ts'
import { demoContractOperator, type ContractRecord } from '../shared/campaign-contract.ts'
import type { CatalogRecord } from '../shared/market-catalog.ts'
import type { PartnerDetails } from '../shared/partner-details.ts'
import type { PosterList, PosterSource } from '../shared/partner-poster.ts'
import type { V4Submission, V4SubmissionList } from '../shared/v4-staff.ts'
import type { IntakeData } from './campaign-intake.ts'
import { responseJson } from './test-response.ts'
import type { MarketNearbyResponse, MarketOffer } from '../shared/market.ts'
import { promoMarketCard } from '../shared/campaign-market.ts'
import { addressError, areaOf, audienceText, offerForCustomer, modeOf, promoDay, submittedTargeting, targetingErrors, validPromo } from '../shared/mvp-promo.ts'
import { periodStart, type BoardCard, type DashboardList, type DashboardOverview, type MarketResponseReport } from '../shared/cabinet-dashboard.ts'
import { PreviewInbox } from './preview-inbox.ts'

type Challenge = operations['requestMvpLogin']['responses'][200]['content']['application/json']
type MvpAccepted = components['responses']['MvpAccepted']['content']['application/json']
type MvpCampaignList = operations['listMvpCampaigns']['responses'][200]['content']['application/json']
type MarketList = operations['listMarketOffers']['responses'][200]['content']['application/json']
type MarketSearch = operations['searchMarketOffers']['responses'][200]['content']['application/json']
type StaffOffers = operations['listStaffOffers']['responses'][200]['content']['application/json']
type ReviewResponse = operations['updateSubmissionReview']['responses'][200]['content']['application/json']

const testDir = mkdtempSync(join(tmpdir(),'partner-platform-'))
const operatorFile=join(testDir,'contract-operator.json')
writeFileSync(operatorFile,JSON.stringify(demoContractOperator))
process.env.CONTRACT_OPERATOR_FILE=operatorFile
process.env.DB_PATH = join(testDir,'test.sqlite')
process.env.ANTHROPIC_API_KEY = ''
process.env.OFFER_IMAGE_PROVIDER = 'demo'
after(() => { db.close(); rmSync(testDir,{recursive:true,force:true}) })
const { createMvp } = await import('./mvp.ts')
const { db } = await import('./db.ts')
const { createV4Staff } = await import('./v4-staff.ts')
const { app } = await import('./index.ts')
const { deliverCampaignMail, sendCampaignMail } = await import('./campaign-mail.ts')
const inbox = new Map<string,string>()
function captureCode(email: string, code: string) {
  inbox.set(email, code)
  return Promise.resolve()
}
const api = createMvp(captureCode)
const staff = createV4Staff({ addresses:['employee@example.test'] }, captureCode)
const post = (body: object, cookie = '') => ({ method:'POST', headers:{ 'Content-Type':'application/json', Cookie:cookie }, body:JSON.stringify(body) })
const cookieOf = (res: Response) => res.headers.get('Set-Cookie')!.split(';')[0]
const profile = { inn:'7707083893', company:'Магазин', addr:'Москва, ул. Первая, 12' }
const promo = { code:'TEST20', off:'20', cond:'на первую покупку', site:'shop.example.test', till:'2099-07-01', fee:'9', check:'2500', via:'постбэк', design:'coffee-teal.png',
  addresses:[profile.addr, 'Москва, ул. Вторая, 33'], online:false, mode:'manual', area:'весь город', city:'Самара',
  gender:'женщины', age:'35 и старше', income:'выше среднего', moment:'день зарплаты', wishes:'По выходным' } satisfies Promo
const locationPoint = {address:promo.addresses[0],latitude:55.742,longitude:37.585}
const contractDetails={legalName:'ООО Партнёр',kpp:'770101001',ogrn:'1027700132195',legalAddress:'г. Самара',signer:'Анна Иванова',signerRole:'Директор',bank:'Банк',bik:'044525225',account:'40702810000000000001',correspondentAccount:'30101810000000000001',taxSystem:'УСН'}
function signedContract(email:string) {
  const id=randomUUID()
  db.prepare('insert into campaign_contracts(id,email,inn,company,created_at,signed_at) values (?,?,?,?,?,?)')
    .run(id,email,profile.inn,profile.company,Date.now(),Date.now())
  return id
}
async function login(email: string) {
  const response = await api.request('/code', post({email}))
  assert.equal(response.status, 200)
  const {challenge} = await responseJson<Challenge>(response)
  const body = {email, challenge, code:inbox.get(email)!}
  const verified = await api.request('/verify',post(body))
  assert.equal(verified.status,200)
  assert.match(verified.headers.get('Set-Cookie')!, /HttpOnly/)
  assert.match(verified.headers.get('Set-Cookie')!, /SameSite=Strict/)
  assert.equal((await api.request('/verify',post(body))).status,401)
  return cookieOf(verified)
}
void test('partner access requires a verified session, including reads after logout', async () => {
  assert.equal((await app.request('/api/mvp/campaigns')).status,401)
  assert.equal((await app.request('/api/mvp/session')).status,401)
  assert.equal((await api.request('/offer-ai',post({}))).status,401)
  assert.equal((await api.request('/site-assets',post({}))).status,401)
  const email = 'access@example.test'
  const cookie = await login(email)
  assert.equal((await api.request('/offer-ai',post({},cookie))).status,400)
  assert.equal((await api.request('/site-assets',post({},cookie))).status,400)
  const session = await api.request('/session',{headers:{cookie}})
  assert.deepEqual(await session.json(),{email,profile:null})
  assert.match(session.headers.get('Cache-Control')!, /no-store/)
  assert.equal((await api.request('/company',post({...profile,inn:'0000000000'},cookie))).status,400)
  assert.equal((await api.request('/company',{method:'POST',headers:{cookie},body:'company=x'})).status,415)
  assert.equal((await api.request('/company',post(profile,cookie))).status,200)
  assert.equal((await api.request('/logout',post({},cookie))).status,200)
  assert.equal((await api.request('/campaigns',{headers:{cookie}})).status,401)
})

void test('independent account drafts, optimistic updates, company scoping and atomic retirement on submission',async t=>{
  const email='draft-owner@example.test',cookie=await login(email),other=await login('draft-other@example.test')
  const id=randomUUID(),extra=randomUUID(),data={promo:{...promo,site:'',locationPoints:[locationPoint]},step:1,adReviewed:false,audienceReviewed:false,sourceReady:true}
  const path='/drafts/'+id
  const write=(version:number,patch:Omit<typeof data,'promo'> & {promo:Promo}=data)=>api.request(path,post({version,data:patch},cookie))
  for (const invalid of [
    {...data.promo, addresses:['Москва, Новый адрес, 5']},
    {...data.promo, online:true},
    {...data.promo, locationPoints:[locationPoint,locationPoint]},
    {...data.promo, locationPoints:[{...locationPoint,longitude:181}]},
  ]) assert.equal((await write(0,{...data,promo:invalid})).status,422)
  assert.equal((await write(0)).status,200)
  assert.deepEqual((await responseJson<SavedPartnerDraft>(await api.request(path,{headers:{cookie}}))).data.promo.locationPoints,[locationPoint])
  assert.equal((await api.request('/drafts/'+extra,post({version:0,data},cookie))).status,200)
  assert.equal((await api.request(path,{headers:{cookie:other}})).status,404)
  assert.deepEqual(await (await api.request('/drafts',{headers:{cookie:other}})).json(),[])
  assert.equal((await write(1,{...data,step:2})).status,200)
  assert.equal((await write(1,{...data,step:3})).status,409)
  assert.equal((await api.request('/company',post(profile,cookie))).status,200)
  assert.equal((await responseJson<DraftSummary[]>(await api.request('/drafts',{headers:{cookie}}))).length,2)
  db.prepare('insert into campaign_contracts(id,email,inn,company,created_at,signed_at) values (?,?,?,?,?,?)').run(id,email,profile.inn,profile.company,Date.now(),Date.now())
  const send={key:id,inn:profile.inn,promo:{...data.promo,brandName:'Утро',redeemAt:'Только в приложении'},draftVersion:1}
  assert.equal((await api.request('/campaigns',post(send,cookie))).status,409)
  const submitted=await api.request('/campaigns',post({...send,draftVersion:2},cookie))
  assert.equal(submitted.status,201)
  const campaign=(await responseJson<MvpAccepted>(submitted)).id
  t.after(()=>{
    db.prepare('delete from campaign_contracts where id=?').run(id)
    db.prepare('delete from v4_submissions where id=?').run(campaign)
  })
  assert.equal((await write(2)).status,409)
  const details=await responseJson<Receipt>(await api.request('/campaigns/'+campaign,{headers:{cookie}}))
  assert.equal(details.promo.redeemAt,undefined)
  const lookup=path+'?includeSubmission=true'
  assert.deepEqual(await responseJson(await api.request(lookup,{headers:{cookie}})),{submissionId:campaign})
  assert.equal(await responseJson(await api.request(lookup,{headers:{cookie:other}})),null)
  assert.equal((await api.request('/company',post(profile,other))).status,200)
  const companies=async(owner:string)=>responseJson<unknown>(await api.request('/companies',{headers:{cookie:owner}}))
  assert.deepEqual(await companies(other),[profile])
  const another={...profile,inn:'0000000018',company:'Другая компания'}
  assert.equal((await api.request('/company',post(another,cookie))).status,200)
  assert.deepEqual(await companies(cookie),[another,{...profile,suggestedBrand:'Утро'}])
  assert.equal((await api.request('/company',post(profile,cookie))).status,200)
  assert.deepEqual((await responseJson<DraftSummary[]>(await api.request('/drafts',{headers:{cookie}}))).map((r:{id:string})=>r.id),[extra])
})

void test('a saved account INN cannot fill a new contract until the partner confirms the company for that draft', async t=>{
  const owner=await login('select-company@example.test'), other=await login('other-company@example.test')
  await api.request('/company',post(profile,owner))
  const id=randomUUID(),draft={promo,step:3,sourceReady:true,adReviewed:true,audienceReviewed:true,contractInput:{inn:'0000000018'}}
  await api.request('/drafts/'+id,post({version:0,data:draft},owner))
  const prepare=(inn:string,version:number)=>api.request('/contracts/'+id,post({inn,draftVersion:version,details:contractDetails,version:0},owner))
  assert.equal((await prepare(profile.inn,1)).status,422)
  const selection={inn:draft.contractInput.inn,company:'ООО Партнёр',addr:'',draftId:id,draftVersion:1}
  assert.equal((await api.request('/company',post(selection,other))).status,409)
  assert.equal((await api.request('/company',post({...selection,draftVersion:0},owner))).status,409)
  assert.equal((await api.request('/company',post(selection,owner))).status,200)
  assert.equal((await api.request('/drafts/'+id,post({version:1,data:{...draft,contractInput:{inn:selection.inn,confirmedInn:selection.inn}}},owner))).status,200)
  for(const invalid of [
    {legalName:'Я'}, {legalAddress:'   '}, {taxSystem:' '}, {bank:'Тест\u0000'}, {signerRole:''},
    {kpp:'77010100A'}, {ogrn:'10277001321950'}, {bik:'1234'}, {account:'407028100000000000011'},
    {correspondentAccount:'3010181000000000000X'}, {contactPhone:'телефон'},
  ]){
    const response=await api.request('/contracts/'+id,post({inn:selection.inn,draftVersion:2,version:0,details:{...contractDetails,...invalid}},owner))
    assert.equal(response.status,422,Object.keys(invalid)[0])
  }
  const contract=await prepare(selection.inn,2)
  assert.equal(contract.status,200)
  assert.equal((await responseJson<ContractRecord>(contract)).inn,selection.inn)
  assert.equal((await api.request('/company',post({...selection,draftVersion:2},owner))).status,409)
  await t.test('организации и реквизиты привязаны к аккаунту и ИНН, разрешение на договор отдельно',async()=>{
    const second={inn:selection.inn,company:selection.company,addr:selection.addr}
    const read=async <T>(path:string,cookie=owner)=>responseJson<T>(await api.request(path,{headers:{cookie}}))
    assert.deepEqual(await read('/companies'),[second,profile])
    assert.deepEqual(await read('/companies',other),[])
    assert.equal((await api.request('/company',post(second,other))).status,200)
    assert.equal((await read<PartnerDetails>('/contracts/defaults',other)).account,undefined)
    assert.deepEqual(await read<PartnerDetails>('/contracts/defaults'),contractDetails)
    assert.equal(await read('/contracts/reusable'),null)
    assert.equal((await api.request('/company',post(profile,owner))).status,200)
    assert.equal((await read<PartnerDetails>('/contracts/defaults')).account,undefined)
    assert.deepEqual(await read('/companies'),[profile,second])
    assert.equal((await api.request('/company',post(second,owner))).status,200)
    assert.deepEqual(await read<PartnerDetails>('/contracts/defaults'),contractDetails)
  })
})

void test('failed delivery, expiry, wrong verification attempts and repeated requests never open a session', async () => {
  const unavailable = createMvp(() => Promise.reject(new Error('local mail offline')))
  assert.equal((await unavailable.request('/code',post({email:'offline@example.test'}))).status,503)
  const email = 'limited@example.test'
  const {challenge} = await responseJson<Challenge>(await api.request('/code',post({email})))
  assert.equal((await api.request('/code',post({email}))).status,429)
  const good = inbox.get(email)!
  for (let i=0; i<5; i++) assert.equal((await api.request('/verify',post({email,challenge,code:good === '000000' ? '111111' : '000000'}))).status,401)
  assert.equal((await api.request('/verify',post({email,challenge,code:good}))).status,401)
  const other = 'expired@example.test'
  const expired = await responseJson<Challenge>(await api.request('/code',post({email:other})))
  db.prepare('update v4_email_codes set sent_at=? where draft_id=?').run(Date.now()-601_000,'mvp:'+expired.challenge)
  assert.equal((await api.request('/verify',post({...expired,email:other,code:inbox.get(other)}))).status,401)
})

void test('parallel local preview logins receive separate one-use challenges', async () => {
  const mailbox = new PreviewInbox()
  const preview = createMvp(() => Promise.reject(new Error('Unexpected mail')),undefined,mailbox)
  const email = mailbox.addresses[0]
  const responses = await Promise.all([1,2].map(() => Promise.resolve(preview.request('/code',post({email})))))
  const challenges = await Promise.all(responses.map(async response => {
    assert.equal(response.status,200)
    return (await responseJson<Challenge>(response)).challenge
  }))
  assert.notEqual(challenges[0],challenges[1])
  for (const challenge of challenges) {
    const code = mailbox.text(challenge).match(/ — (\d{6})/)![1]
    const verify = (value:string) => preview.request('/verify',post({email,challenge,code:value}))
    assert.equal((await verify(code === '000000' ? '111111' : '000000')).status,401)
    assert.equal((await verify(code)).status,200)
    assert.equal((await verify(code)).status,401)
    assert.doesNotMatch(mailbox.text(challenge),/ — \d{6}/)
  }
})

void test('Точки продаж — необязательные строки, дубли и переход в онлайн', () => {
  const addresses=['  '+profile.addr+'  ','  ',promo.addresses[1]]
  const draft={...promo,addresses,locationPoints:[locationPoint]}
  assert.ok(targetingErrors({addresses:['', ' ']}).addresses)
  assert.ok(targetingErrors({addresses:[profile.addr,'Сам']}).addresses)
  assert.equal(targetingErrors(draft).addresses,'')
  assert.equal(validPromo(draft),false)
  const ready=submittedTargeting(draft)
  assert.deepEqual(ready.addresses,promo.addresses)
  assert.deepEqual(ready.locationPoints,[locationPoint])
  assert.equal(validPromo({...promo,...ready}),true)
  const duplicate=[profile.addr,'  '+profile.addr.toUpperCase()+'  ']
  assert.equal(addressError(duplicate,0),'')
  assert.equal(addressError(duplicate,1),'Эта точка уже добавлена')
  const online=submittedTargeting({...draft,online:true})
  assert.deepEqual(online.addresses,[])
  assert.deepEqual(online.locationPoints,[])
})

void test('Ручные настройки восстанавливаются без режима, скрытые фильтры не уходят в кампанию',()=>{
  for(const old of [{gender:'женщины'},{age:'18–34'},{income:'средний'},{moment:'любые'},{wishes:'По выходным'},{city:'Тула'}]){
    assert.equal(modeOf(old),'manual')
  }
  assert.equal(modeOf({wishes:'  ',city:''}),'auto')
  assert.equal(areaOf({city:'Тула'}),'весь город')
  const nearby={...promo,area:'рядом с точкой',city:'12'}
  assert.equal(submittedTargeting(nearby).city,undefined)
  assert.equal(areaOf({...nearby,online:true}),'вся Россия')
  assert.equal(areaOf({...nearby,online:false}),'рядом с точкой')
  for(const online of [false,true]){
    const hidden={...promo,mode:'auto',online,city:'12',wishes:'я'.repeat(401)} as const
    const ready=submittedTargeting(hidden)
    assert.equal(ready.area,online?'вся Россия':'рядом с точкой')
    for(const key of ['city','age','income','gender','moment','wishes'] as const)assert.equal(ready[key],undefined)
    assert.equal(targetingErrors(hidden).city,'')
    assert.equal(targetingErrors(hidden).wishes,'')
    assert.equal(validPromo({...hidden,...ready}),true)
  }
})

void test('Бренд, инструкция и пожелания зависят от явно выбранных настроек',()=>{
  const online={...promo,online:true,terms:'Скидка не суммируется',redeemAt:' В корзине приложения '}
  const offer=offerForCustomer(online,'','Утро')
  assert.equal(offer.brandName,'Утро')
  assert.equal(offerForCustomer({...online,brandName:''},'','Утро').brandName,'')
  assert.equal(offerForCustomer({...online,brandName:'Заря'},'','Утро').brandName,'Заря')
  assert.equal(promoMarketCard(offer,profile.company).description,'В корзине приложения\nСкидка не суммируется')
  assert.equal(offerForCustomer(online,'shop.example.test').redeemAt,undefined)
  assert.equal(offerForCustomer({...online,online:false},'').redeemAt,undefined)
  assert.equal(online.redeemAt,' В корзине приложения ')
  assert.doesNotMatch(audienceText(offer),/По выходным/)
  assert.equal(submittedTargeting(offer).wishes,'По выходным')
  assert.equal(submittedTargeting({...offer,mode:'auto'}).wishes,undefined)
})

void test('Город обязателен только при показе в городе, а длина пожеланий проверяется до отправки',()=>{
  for (const city of ['','  ','А','12345','..','а-1','Москва@','https://example.ru','А'.repeat(81)]){
    assert.ok(targetingErrors({...promo,city}).city,city)
    assert.equal(validPromo({...promo,city}),false,city)
  }
  for (const city of ['Яр','Орёл','Йошкар-Ола','Ростов-на-Дону','Старый Оскол','Санкт‑Петербург','ЗАТО Северск','А'.repeat(80)]){
    assert.equal(validPromo({...promo,city}),true,city)
  }
  const entered={...promo,city:'  Самара  ',wishes:'  По утрам  '}
  assert.equal(submittedTargeting(entered).city,'Самара')
  assert.equal(submittedTargeting(entered).wishes,'По утрам')
  assert.equal(entered.city,'  Самара  ')
  assert.equal(validPromo({...promo,wishes:'а'.repeat(401)}),false)
  assert.equal(validPromo({...promo,mode:'auto',area:'весь город'}),false)
})

void test('Черновик допускает незаполненный город, неизвестные фильтры не перезаписывают сохранённый выбор',async()=>{
  const email='audience-check@example.test',cookie=await login(email),path='/drafts/'+randomUUID()
  const data={promo:{...promo,city:''},step:1,sourceReady:true,adReviewed:false,audienceReviewed:false}
  const write=(version:number,patch:object)=>api.request(path,post({version,data:{...data,promo:{...data.promo,...patch}}},cookie))
  assert.equal((await write(0,{})).status,200)
  for(const bad of [{mode:'?'},{mode:42},{area:'?'},{city:7},{gender:'?'},{age:'?'},{income:null},{moment:false},{wishes:{}}]){
    assert.equal((await write(1,bad)).status,422,JSON.stringify(bad))
  }
  const saved=await responseJson<SavedPartnerDraft>(await api.request(path,{headers:{cookie}}))
  assert.equal(saved.version,1)
  assert.deepEqual(saved.data,data)
  assert.equal((await write(1,{city:'Уфа'})).status,200)
})

void test('validation covers every section before the receipt or the mail queue is written', async () => {
  const email='validation@example.test'
  const cookie = await login(email)
  await api.request('/company',post(profile,cookie))
  const submit = (p: unknown, accepted = true) => api.request('/campaigns',post({key:randomUUID(),inn:profile.inn,accepted,promo:p},cookie))
  assert.equal((await submit(promo,false)).status,422)
  assert.equal((await submit(promo,true)).status,422)
  const key=signedContract(email)
  const before = db.prepare('select count(*) n from v4_submissions').get()!.n
  for (const patch of [{code:'a'}, {code:'AB CDE'}, {code:'T'.repeat(21)}, {off:'-9'}, {off:'1.5'}, {off:'100'}, {off:'0'}, {off:'91'}, {till:promoDay()}, {city:'я'.repeat(81)}, {cond:'x'.repeat(61)}, {cond:'   '}, {cond:''}, {redeemAt:42}, {redeemAt:'a'.repeat(6001)}, {site:'без сайта'}, {till:'2099-02-30'}, {fee:'2'}, {check:'0'},
    {via:'?'}, {design:'?'}, {mode:'?'}, {city:''}, {city:'12'}, {gender:'?'}, {age:'?'}, {income:'?'}, {moment:'?'}, {area:'?'}, {wishes:'x'.repeat(401)},
    {addresses:[]}, {addresses:['город, дом',' ГОРОД,  ДОМ ']}, {addresses:[5]}, {online:true,area:'рядом с точкой'},
    {photo:{name:'фото.png',src:'data:image/png;base64,YWJj'}}]) {
    assert.equal((await api.request('/campaigns',post({key,inn:profile.inn,promo:{...promo,...patch}},cookie))).status,422,JSON.stringify(patch))
  }
  assert.equal(db.prepare('select count(*) n from v4_submissions').get()!.n,before)
  const online={...promo,online:true,addresses:[],mode:'auto',area:'вся Россия',city:undefined}
  assert.equal(validPromo(online),true)
  assert.equal(validPromo({...online,site:'',terms:'  '}),false)
  assert.equal(validPromo({...online,site:'',terms:'Скидка не суммируется',redeemAt:'  '}),false)
  assert.equal(validPromo({...online,site:'',terms:'Скидка не суммируется',redeemAt:'Введите промокод в корзине приложения.'}),true)
  assert.equal(validPromo({...promo,site:''}),true)
  assert.equal((await api.request('/campaigns',post({key,inn:profile.inn,promo:{...online,site:''}},cookie))).status,422)
})

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yFYcAAAAASUVORK5CYII='

void test('Пограничные значения полей предложения и аудитории',()=>{
  for(const off of ['1','9','10','89','90'])assert.ok(validPromo({...promo,code:'ЛЕТО',off,till:promoDay(1)}))
  assert.ok(validPromo({...promo,code:'Я'.repeat(20),cond:'а'.repeat(60),city:'я'.repeat(80),wishes:'я'.repeat(400)}))
  assert.ok(targetingErrors({...promo,city:'я'.repeat(81)}).city)
  assert.ok(targetingErrors({...promo,wishes:'а'.repeat(401)}).wishes)
  assert.equal(targetingErrors({...promo,mode:'auto',wishes:'а'.repeat(401)}).wishes,'')
})

void test('Ошибка в фото или логотипе не затирает черновик и не создаёт кампанию',async()=>{
  const email='media-validation@example.test',cookie=await login(email)
  await api.request('/company',post(profile,cookie))
  const key=signedContract(email),path='/drafts/'+randomUUID()
  const photo={name:'фото.png',src:'data:image/png;base64,'+png}
  const data={step:1,sourceReady:true,adReviewed:false,audienceReviewed:false,promo:{...promo,photo}}
  assert.equal((await api.request(path,post({version:0,data},cookie))).status,200)
  for(const patch of [
    {photo:{...photo,name:'  '}},{photo:{...photo,name:'а'.repeat(256)}},{photo:{...photo,name:'фото\n.png'}},
    {photo:{...photo,variant:-1}},{photo:{...photo,variant:1.5}},{photo:{...photo,variant:1_000_000}},
    {photo:{...photo,src:'data:image/png;base64,YWJj'}},{photo:{...photo,src:photo.src.slice(0,-12)}},
    {photo:{...photo,src:photo.src.replace('png','webp')}},{photo:{...photo,src:photo.src+'A'.repeat(550_000)}},
    {logo:{...photo,src:'data:image/webp;base64,AAAA'}},{logo:{...photo,website:'https://'}},{usePhoto:'да'},
  ]){
    const invalid={...promo,...patch}
    assert.equal((await api.request(path,post({version:1,data:{...data,promo:invalid}},cookie))).status,422)
    assert.equal((await api.request('/campaigns',post({key,inn:profile.inn,promo:invalid},cookie))).status,422)
  }
  const saved=await responseJson<SavedPartnerDraft>(await api.request(path,{headers:{cookie}}))
  assert.equal(saved.version,1)
  assert.deepEqual(saved.data,data)
  assert.deepEqual((await responseJson<MvpCampaignList>(await api.request('/campaigns',{headers:{cookie}}))).items,[])
  assert.equal((await api.request(path,post({version:1,data:{...data,promo}},cookie))).status,200)
})

void test('submission, retry, owner receipt, staff search/detail, image and queued mail agree', async () => {
  const email = 'partner@example.test'
  const owner = await login(email), other = await login('other@example.test')
  await api.request('/company',post(profile,owner))
  await api.request('/company',post(profile,other))
  const photo = {name:'кофе.png',src:'data:image/png;base64,'+png}
  const payload = {inn:profile.inn,key:signedContract(email),promo:{...promo,photo}}
  const responses = await Promise.all([1,2].map(() => Promise.resolve(api.request('/campaigns',post(payload,owner)))))
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,201])
  const [{id}, retry] = await Promise.all(responses.map(r=>responseJson<MvpAccepted>(r)))
  assert.equal(retry.id,id)
  const received = await responseJson<Receipt>(await api.request('/campaigns/'+id,{headers:{cookie:owner}}))
  assert.deepEqual(received.profile,profile)
  assert.deepEqual(received.promo,payload.promo)
  assert.equal((await responseJson<MvpCampaignList>(await api.request('/campaigns',{headers:{cookie:owner}}))).items.length,1)
  assert.deepEqual((await responseJson<MvpCampaignList>(await api.request('/campaigns',{headers:{cookie:other}}))).items,[])
  assert.equal((await api.request('/campaigns/'+id,{headers:{cookie:other}})).status,404)
  assert.equal((await staff.request('/submissions/'+id,{headers:{cookie:owner}})).status,401)
  const employee = 'employee@example.test'
  await staff.request('/code',post({email:employee}))
  const staffCookie = cookieOf(await staff.request('/verify',post({email:employee,code:inbox.get(employee)})))
  const found = await responseJson<V4SubmissionList>(await staff.request('/submissions/search',post({query:email},staffCookie)))
  assert.equal(found.items[0].id,id)
  const readOverview = async (cookie:string) => responseJson<DashboardOverview>(await api.request('/dashboard',{headers:{cookie}}))
  const empty = await readOverview(other)
  assert.deepEqual(empty.groups,[])
  assert.deepEqual(empty.recent,[])
  const overview = await readOverview(owner)
  assert.deepEqual(overview.recent.map((row:{id:string})=>row.id),[id])
  assert.deepEqual(overview.groups,[{day:overview.today,status:'review',channel:'places',verified:0,count:1}])
  const filtered = await responseJson<DashboardList>(await api.request('/dashboard/rows',post({q:'МАГАЗИН',status:'review',page:'9'},owner)))
  assert.equal(filtered.page,1)
  assert.equal(filtered.total,1)
  assert.equal(filtered.items[0].id,id)
  const periodRows=async(days:number)=>(await responseJson<DashboardList>(await api.request('/dashboard/rows',post({days,status:'review'},owner)))).items
  const lastWeek=(overview.today-6)*86_400_000-10_800_000
  db.prepare('update v4_submissions set submitted_at=? where id=?').run(lastWeek-1,id)
  assert.equal((await periodRows(7)).length,0)
  assert.equal((await periodRows(30))[0].id,id)
  db.prepare('update v4_submissions set submitted_at=? where id=?').run(lastWeek,id)
  assert.equal((await periodRows(7))[0].id,id)
  db.prepare('update v4_submissions set submitted_at=? where id=?').run(overview.recent[0].submittedAt,id)
  assert.equal((await responseJson<DashboardList>(await api.request('/dashboard/rows',post({q:email},other)))).total,0)
  assert.equal((await staff.request('/dashboard',{headers:{cookie:owner}})).status,401)
  assert.equal((await staff.request('/dashboard/rows',post({q:email},owner))).status,401)
  assert.equal((await responseJson<DashboardList>(await staff.request('/dashboard/rows',post({q:email},staffCookie)))).items[0].id,id)
  const card = await responseJson<V4Submission>(await staff.request('/submissions/'+id,{headers:{cookie:staffCookie}}))
  assert.deepEqual(card.mvp,promo)
  assert.deepEqual(card.mvpProfile,profile)
  assert.deepEqual(card.audience,[1,1,2,2,2])
  assert.deepEqual(card.addresses,promo.addresses)
  assert.equal(card.email,email)
  assert.equal(card.offer.promo,promo.code)
  assert.equal(card.offerImage,photo.name)
  const image = await staff.request('/submissions/'+id+'/offer-image',{headers:{cookie:staffCookie}})
  assert.equal(Buffer.from(await image.arrayBuffer()).toString('base64'),png)
  let deliveries = 0
  const deliver = () => deliverCampaignMail(row => sendCampaignMail(row,'robot@example.test',async message => {
    deliveries++
    const { text } = message
    const attachment = message.attachments?.at(-1)?.content
    assert.ok(typeof text === 'string')
    assert.ok(Buffer.isBuffer(attachment))
    for (const value of [email,profile.company, ...promo.addresses,promo.code,promo.via,promo.fee+' %',promo.check+' ₽',promo.city,promo.wishes]) assert.ok(text.includes(value),value)
    assert.equal(attachment.toString('base64'),png)
    return Promise.resolve()
  }))
  await deliver(); await deliver()
  assert.equal(deliveries,1)
  assert.ok(db.prepare('select mail_sent_at from v4_submissions where id=?').get(id)?.mail_sent_at)
})


void test('print sources use verified email and current INN for both intake paths, including original artwork', async () => {
  const email = 'print@example.test', owner = await login(email)
  const other = await login('another-print@example.test')
  for (const cookie of [owner,other]) await api.request('/company',post(profile,cookie))
  const {id} = await responseJson<MvpAccepted>(await api.request('/campaigns',post({inn:profile.inn,key:signedContract(email),promo},owner)))
  const list = async (cookie:string) => responseJson<PosterList>(await api.request('/poster-sources',{headers:{cookie}}))
  const detail = (cookie:string,key:string) => api.request('/poster-sources/'+key,{headers:{cookie}})
  assert.equal((await api.request('/poster-sources')).status,401)
  const guarded = await api.request('/poster-sources',{headers:{cookie:owner,'X-Mvp-Account':'another-print@example.test'}})
  assert.equal(guarded.status,409)
  const asStaff = createMvp(()=>Promise.resolve(),()=>'staff')
  for (const path of ['/poster-sources','/poster-sources/'+id]) {
    assert.equal((await asStaff.request(path,{headers:{cookie:owner}})).status,403)
  }
  const ownResponse = await detail(owner,id)
  assert.match(ownResponse.headers.get('Cache-Control') ?? '',/no-store/)
  assert.equal(ownResponse.headers.get('X-Content-Type-Options'),'nosniff')
  const poster = await responseJson<PosterSource>(ownResponse)
  assert.equal(poster.image,'/img/offer-variants/coffee-teal.png')
  assert.equal(poster.benefit,'−20%')
  assert.match(poster.subline,/TEST20/)
  assert.match(poster.terms,/01\.07\.2099/)
  const v4id=randomUUID()
  const stored = db.prepare('select data from v4_submissions where id=?').get(id)?.data
  assert.ok(typeof stored === 'string')
  const submitted = JSON.parse(stored) as IntakeData
  const source={...submitted,email:email.toUpperCase(),mvp:undefined,mvpProfile:undefined,
    logoImage:{name:'logo.png',type:'image/png',base64:'bG9nbw=='},offerImage:{name:'photo.webp',type:'image/webp',base64:'cGhvdG8='}}
  db.prepare('insert into v4_submissions(id,draft_id,digest,data,submitted_at,mail_next_at) values(?,?,?,?,?,?)')
    .run(v4id,v4id,'fixture',JSON.stringify(source),Date.now()+1,Date.now())
  assert.deepEqual((await list(owner)).items.map((item:{id:string})=>item.id),[v4id,id])
  const creative=await responseJson<PosterSource>(await detail(owner,v4id))
  assert.equal(creative.image,'data:image/webp;base64,cGhvdG8=')
  assert.equal(creative.logo,'data:image/png;base64,bG9nbw==')
  assert.deepEqual((await list(other)).items,[])
  assert.equal((await detail(other,v4id)).status,404)
  assert.equal((await detail(other,id)).status,404)
  assert.equal((await api.request('/poster-sources?offset=-1',{headers:{cookie:owner}})).status,400)
  assert.equal((await detail('',id)).status,401)
  assert.equal((await api.request('/company',post({...profile,inn:'7701000001'},owner))).status,200)
  assert.deepEqual((await list(owner)).items,[])
  assert.equal((await detail(owner,id)).status,404)
})

void test('publication requires moderation and erid, precedes payment, survives restart and expires everywhere', async t => {
  const owner = await login('market-owner@example.test')
  const member = 'moderator@example.test'
  db.prepare('insert into v4_staff_members values (?,?,?)').run(member,Date.now(),'fixture')
  const moderator = await login(member)
  const moderatorSession = await responseJson<MvpSession>(await api.request('/session',{headers:{cookie:moderator}}))
  assert.equal(moderatorSession.role,'staff')
  assert.equal((await api.request('/campaigns',{headers:{cookie:moderator}})).status,403)
  assert.equal((await staff.request('/team',{headers:{cookie:moderator}})).status,403)
  const partner = {...profile,category:'Кофейня',addr:'Юридический адрес партнёра'}
  await api.request('/company',post(partner,owner))
  const campaignKey = signedContract('market-owner@example.test')
  const launch = (target: Promo) => api.request('/campaigns',post({inn:profile.inn,key:campaignKey,promo:target},owner))
  assert.equal((await launch({...promo,locationPoints:[{...locationPoint,address:partner.addr}]})).status,422)
  const terms='Скидка действует по будням с 12 до 16 часов.\nПри заказе от 1 000 ₽. С другими предложениями не суммируется.'
  assert.equal((await launch({...promo,terms:'a'.repeat(6001)})).status,422)
  const submission = await launch({...promo,terms,design:'plain',locationPoints:[{...locationPoint,address:locationPoint.address.toUpperCase()}]})
  assert.equal(submission.status,201)
  const {id} = await responseJson<MvpAccepted>(submission)
  const boardCard = async () => {
    const cards = await responseJson<BoardCard[]>(await staff.request('/board',{headers:{cookie:moderator}}))
    return cards.find(card=>card.id===id)
  }
  assert.equal((await boardCard())?.milestone,'signed')
  assert.equal((await boardCard())?.channel,'places')
  const reviewPath = '/submissions/'+id+'/review'
  const save = (reviewed:boolean,paid:boolean,erid:string,version:number,cookie=moderator) => staff.request(reviewPath,post({reviewed,paid,erid,version},cookie))
  const publicApi = (path:string) => app.request('/api/market/offers'+path)
  const feed = async () => (await responseJson<MarketList>(await publicApi(''))).items.filter((o: {source?:unknown})=>!o.source)
  const nearby = async (): Promise<MarketNearbyResponse['items']> => {
    const response = await app.request('/api/market/nearby')
    assert.equal(response.status,200)
    return (await responseJson<MarketNearbyResponse>(response)).items
  }
  assert.equal((await save(true,true,'ExampleErid',0,owner)).status,401)
  assert.equal((await save(true,true,'ExampleErid',0,'')).status,401)
  assert.equal((await save(true,true,'bad erid',0)).status,400)
  assert.equal((await save(false,true,'ExampleErid',0)).status,200)
  assert.equal((await boardCard())?.milestone,'signed')
  assert.deepEqual(await feed(),[])
  assert.deepEqual(await nearby(),[])
  assert.equal((await save(true,false,'ExampleErid',0)).status,409)
  assert.equal((await save(true,true,'',1)).status,200)
  assert.equal((await boardCard())?.milestone,'signed')
  assert.deepEqual(await feed(),[])
  const move = (status:string,version:number) => staff.request('/submissions/'+id+'/stage',post({status,version},moderator))
  assert.equal((await move('published',2)).status,422)
  const confirmed = await responseJson<ReviewResponse>(await save(true,false,'ExampleErid',2))
  const key = confirmed.review.publicId
  assert.ok(key && key !== id)
  assert.equal(confirmed.review.status,'published')
  assert.equal(confirmed.review.paid,false)
  assert.equal((await responseJson<ReviewResponse>(await save(true,false,'ExampleErid',2))).changed,false)
  assert.equal((await publicApi('/'+id)).status,404)
  const live = await feed()
  assert.equal(live.length,1)
  assert.equal(live[0].id,key)
  assert.equal(live[0].description,terms)
  assert.equal((await responseJson<Receipt>(await api.request('/campaigns/'+id,{headers:{cookie:owner}}))).promo.terms,terms)
  assert.equal(live[0].image,'')
  assert.equal((await publicApi('/'+key+'/image')).status,404)
  assert.deepEqual(live[0].addresses,promo.addresses)
  assert.deepEqual(live[0].locationPoints,[locationPoint])
  const publicAddresses = await nearby()
  assert.deepEqual(publicAddresses.map(row=>[row.offerId,row.address,row.point]), [
    [key,promo.addresses[0],{latitude:locationPoint.latitude,longitude:locationPoint.longitude}],
    [key,promo.addresses[1],undefined],
  ])
  for (const row of publicAddresses) {
    assert.deepEqual(Object.keys(row).filter(field=>field!=='point').sort(),['address','benefit','brand','group','image','offerId','title'])
  }
  const importedId = randomUUID(), onlineId = randomUUID()
  const legacyAddress = 'Москва, ул. Третья, 1'
  const importedCard = {...live[0],id:importedId,addresses:[legacyAddress,legacyAddress.toUpperCase()],image:'data:image/png;base64,AAAA'}
  const insertImport = db.prepare('insert into market_imports values (?,?,?,?)')
  const deleteImports = db.prepare('delete from market_imports where public_id in (?,?)')
  insertImport.run(importedId,Date.now()-1,promo.till,JSON.stringify(importedCard))
  insertImport.run(onlineId,Date.now()-1,promo.till,JSON.stringify({...importedCard,id:onlineId,online:true}))
  t.after(()=>deleteImports.run(importedId,onlineId))
  const imported = (await nearby()).filter(row=>row.offerId===importedId)
  assert.equal(imported.length,1)
  assert.equal(imported[0].address,legacyAddress)
  assert.equal(imported[0].image,'')
  assert.equal(imported[0].point,undefined)
  assert.ok(!(await nearby()).some(row=>row.offerId===onlineId))
  db.prepare('update market_imports set card=? where public_id=?').run(JSON.stringify({...importedCard,locationPoints:undefined}),importedId)
  assert.deepEqual((await nearby()).filter(row=>row.offerId===importedId),imported)
  deleteImports.run(importedId,onlineId)
  assert.equal(live[0].group,'food')
  for (const privateValue of [id,partner.inn,partner.addr,member,'market-owner@example.test',promo.via,promo.wishes,promo.check]) {
    assert.ok(!JSON.stringify(live).includes(privateValue),privateValue)
  }
  assert.equal((await responseJson<MarketList>(await publicApi('?category=beauty'))).items.length,0)
  assert.equal((await publicApi('?offset=-1')).status,400)
  const persisted = execFileSync(process.execPath,['--disable-warning=ExperimentalWarning','--input-type=module','-e',
    "const {app}=await import('./server/index.ts'); const r=await app.request('/api/market/offers'); console.log((await r.json()).items[0].id)"],
    {encoding:'utf8'})
  assert.equal(persisted.trim(),key)
  const partnerStatus = async () => {
    const status = (await responseJson<Receipt>(await api.request('/campaigns/'+id,{headers:{cookie:owner}}))).status
    const rows = await responseJson<DashboardList>(await api.request('/dashboard/rows',post({status},owner)))
    const overview = await responseJson<DashboardOverview>(await api.request('/dashboard',{headers:{cookie:owner}}))
    assert.equal(rows.items[0].status,status)
    assert.equal(overview.groups[0].status,status)
    return status
  }
  assert.equal(await partnerStatus(),'published')
  const publication = () => db.prepare('select published_at,until_day,card from market_publications where submission_id=?').get(id)
  const eventCount = () => db.prepare('select count(*) n from campaign_stage_events where submission_id=?').get(id)?.n
  const published = publication()
  const beforePayment = eventCount()
  const paid = await responseJson<ReviewResponse>(await save(true,true,'ExampleErid',3))
  assert.equal(paid.review.paid,true)
  assert.equal(await partnerStatus(),'published')
  assert.deepEqual(publication(),published)
  assert.equal(eventCount(),beforePayment)
  assert.equal((await publicApi('/'+key)).status,200)
  assert.equal((await save(true,false,'ExampleErid',4)).status,200)
  assert.equal(await partnerStatus(),'published')
  assert.equal((await move('stopped',5)).status,200)
  assert.equal(await partnerStatus(),'stopped')
  assert.equal((await boardCard())?.milestone,'published')
  assert.equal((await publicApi('/'+key)).status,404)
  assert.deepEqual(await nearby(),[])
  const paused = publication()
  const beforePausedPayment = eventCount()
  const paidWhilePaused = await responseJson<ReviewResponse>(await save(true,true,'ExampleErid',6))
  assert.equal(paidWhilePaused.review.paid,true)
  assert.equal(await partnerStatus(),'stopped')
  assert.deepEqual(publication(),paused)
  assert.equal(eventCount(),beforePausedPayment)
  assert.equal((await publicApi('/'+key)).status,404)
  const resumed = await responseJson<ReviewResponse>(await move('published',7))
  assert.equal(resumed.review.publicId,key)
  assert.equal(await partnerStatus(),'published')
  db.prepare("update market_publications set until_day='2000-01-01' where submission_id=?").run(id)
  assert.equal(await partnerStatus(),'archived')
  db.prepare("update v4_submissions set data=json_set(data,'$.offer.until','2000-01-01') where id=?").run(id)
  assert.equal((await move('published',8)).status,422)
  assert.equal((await boardCard())?.milestone,'published')
  assert.deepEqual(await feed(),[])
  assert.equal((await publicApi('/'+key)).status,404)
  assert.deepEqual(await nearby(),[])
  const search = await app.request('/api/market/search',post({query:'Кофейня'}))
  assert.deepEqual((await responseJson<MarketSearch>(search)).items.filter((o:{source?:unknown})=>!o.source),[])
  const expired = publication()
  const beforeExpiredPayment = eventCount()
  const paidExpired = await responseJson<ReviewResponse>(await save(true,false,'ExampleErid',8))
  assert.equal(paidExpired.review.status,'expired')
  assert.deepEqual(publication(),expired)
  assert.equal(eventCount(),beforeExpiredPayment)
  const receipt = await api.request('/campaigns/'+id,{headers:{cookie:owner}})
  assert.equal((await responseJson<Receipt>(receipt)).status,'archived')
  db.prepare('delete from v4_staff_members where email=?').run(member)
  assert.equal((await save(false,true,'ExampleErid',9)).status,401)
})

void test('public deployment serves platform API without exposing prototype actions or legacy login', async () => {
  const mode = process.env.PARTNERS_ONLY
  process.env.PARTNERS_ONLY = 'true'
  try {
    assert.equal((await app.request('/api/health')).status,200)
    assert.equal((await app.request('/api/market/offers')).status,200)
    assert.equal((await app.request('/api/mvp/session')).status,401)
    const worker = 'image-staff@example.test'
    const partnerEmail = 'image-partner@example.test'
    db.prepare('insert into v4_staff_members values (?,?,?)').run(worker,Date.now(),'fixture')
    const employee = await login(worker), partner = await login(partnerEmail)
    const input = { category:'Кофейня', title:'На кофе и завтрак', description:'Капучино и круассаны', variant:0 }
    const imageRequest = (path:string, cookie = '', value:unknown = input, account = '') => {
      const body = new FormData()
      body.set('input',JSON.stringify(value))
      return app.request(path,{method:'POST',headers:{cookie,...(account && {'X-Mvp-Account':account})},body})
    }
    const imagePath = '/api/mvp/offer-image'
    assert.equal((await imageRequest(imagePath)).status,401)
    assert.equal((await imageRequest(imagePath,employee)).status,403)
    assert.equal((await imageRequest(imagePath,partner)).status,409)
    assert.equal((await imageRequest(imagePath,partner,input,worker)).status,409)
    assert.equal((await imageRequest(imagePath,partner,{...input,description:'я'.repeat(2001)},partnerEmail)).status,400)
    const image = await imageRequest(imagePath,partner,input,partnerEmail)
    assert.equal(image.status,200)
    assert.equal(image.headers.get('X-Offer-Image-Source'),'demo')
    assert.equal(image.headers.get('Content-Type'),'image/png')
    assert.ok((await image.arrayBuffer()).byteLength > 0)
    assert.equal((await imageRequest('/api/v4/offer-image',partner)).status,404)
    assert.equal((await app.request('/api/v4/staff/submissions/search',post({}))).status,401)
    for (const path of ['/api/session','/api/catalog','/api/v4/staff/code','/api/v4/staff/verify']) {
      const res = await app.request(path,path.includes('/staff/') ? post({}) : {})
      assert.equal(res.status,404,path)
      assert.equal(res.headers.get('Set-Cookie'),null)
    }
  } finally {
    if (mode === undefined) delete process.env.PARTNERS_ONLY
    else process.env.PARTNERS_ONLY=mode
  }
})

void test('staff edits persist, reindex immediately, reject stale writes and preserve the publication gate',async()=>{
  const worker='registry-staff@example.test'
  db.prepare('insert into v4_staff_members values(?,?,?)').run(worker,Date.now(),'fixture')
  const staffCookie=await login(worker), partnerCookie=await login('registry-partner@example.test')
  const id='beef0000-0000-5000-8000-000000004263', url='/offers/'+id
  assert.equal((await staff.request('/offers')).status,401)
  assert.equal((await staff.request(url,{headers:{cookie:partnerCookie}})).status,401)
  const read=async()=>await responseJson<CatalogRecord>(await staff.request(url,{headers:{cookie:staffCookie}}))
  const before=await read()
  const changes={version:before.version,fields:{...before.fields,brand:'Студия ирисов',description:'Бесплатная каллиграфия',group:'fun'}}
  assert.equal((await staff.request(url,post(changes,partnerCookie))).status,401)
  assert.equal((await staff.request(url,post({...changes,fields:{...changes.fields,group:'missing'}},staffCookie))).status,400)
  assert.equal((await staff.request(url,post(changes,staffCookie))).status,200)
  assert.equal((await staff.request(url,post(changes,staffCookie))).status,409)
  const find=async(q:string)=>await responseJson<MarketSearch>(await app.request('/api/market/search',post({query:q})))
  assert.equal((await find('каллиграфия')).items[0].catalog?.brand,'Студия ирисов')
  const restarted=execFileSync(process.execPath,['--disable-warning=ExperimentalWarning','--input-type=module','-e',
    "await import('./server/market.ts');const {searchMarket}=await import('./server/market-catalog.ts');console.log(searchMarket('каллиграфия',0).items[0].catalog.brand)"],{encoding:'utf8'})
  assert.equal(restarted.trim(),'Студия ирисов')
  const previous=await read()
  await staff.request(url,post({version:previous.version,fields:before.fields},staffCookie))
  assert.equal((await find('каллиграфия')).total,0)
  const hidden=(await responseJson<StaffOffers>(await staff.request('/offers?status=unpublished',{headers:{cookie:staffCookie}}))).items
  assert.ok(hidden.some((r:{origin:string})=>r.origin==='partner'))
  const draft=hidden[0]
  assert.equal((await staff.request('/offers/'+draft.key,post({version:draft.version,fields:{...draft.fields,brand:'Телемастерская'}},staffCookie))).status,200)
  assert.equal((await find('Телемастерская')).total,0)
})

void test('board moves are versioned, update both cabinets and the market, and notify only the owner',async()=>{
  const owner=await login('stage-owner@example.test'), stranger=await login('stage-stranger@example.test')
  const employee='stage-staff@example.test'
  db.prepare('insert into v4_staff_members values (?,?,?)').run(employee,Date.now(),'fixture')
  const moderator=await login(employee)
  const cards=async()=>await responseJson<BoardCard[]>(await staff.request('/board',{headers:{cookie:moderator}}))
  const stageCounts=async()=>{
    const overview=await responseJson<DashboardOverview>(await staff.request('/dashboard',{headers:{cookie:moderator}}))
    assert.ok(overview.funnel)
    const counts:Partial<Record<string,number>>={}
    for(const row of overview.funnel)counts[row.status]=(counts[row.status]??0)+row.count
    return counts
  }
  const baseline=await stageCounts()
  const before=(await cards()).filter(c=>c.email==='stage-owner@example.test')
  assert.equal(before.length,1)
  assert.equal(before[0].kind,'client')
  assert.equal(before[0].status,'authorization')
  assert.equal('milestone' in before[0],false)
  assert.equal('channel' in before[0],false)
  assert.equal((await cards()).some(c=>c.email===employee),false)
  await api.request('/company',post(profile,owner))
  assert.equal((await cards()).find(c=>c.id===before[0].id)?.inn,profile.inn)
  const authRows=await responseJson<DashboardList>(await staff.request('/dashboard/rows',post({q:profile.inn.slice(0,6),status:'authorization'},moderator)))
  assert.ok(authRows.items.some((r:{id:string})=>r.id===before[0].id))
  const {id}=await responseJson<MvpAccepted>(await api.request('/campaigns',post({inn:profile.inn,key:signedContract('stage-owner@example.test'),promo},owner)))
  const board=async()=>(await responseJson<BoardCard[]>(await staff.request('/board',{headers:{cookie:moderator}}))).find(r=>r.id===id)!
  const move=(status:string,version:number,cookie=moderator)=>staff.request('/submissions/'+id+'/stage',post({status,version},cookie))
  const notices=async(cookie:string)=>(await responseJson<components['schemas']['CampaignNotifications']>(await api.request('/notifications',{headers:{cookie}})))
  assert.equal((await staff.request('/board',{headers:{cookie:owner}})).status,401)
  assert.equal((await move('contract',0,owner)).status,401)
  assert.equal((await move('invented',0)).status,400)
  assert.equal((await move('published',0)).status,422)
  assert.equal((await board()).status,'review')
  assert.equal((await move('authorization',0)).status,422)
  assert.equal((await notices(owner)).unread,0)
  const both=await Promise.all([move('contract',0),move('archived',0)])
  assert.deepEqual(both.map(r=>r.status).sort(),[200,409])
  const first=await board()
  assert.equal((await responseJson<{changed:boolean}>(await move(first.status,0))).changed,false)
  const second=first.status==='contract'?'review':'contract'
  await move(second,first.version)
  const published=await responseJson<ReviewResponse>(await staff.request('/submissions/'+id+'/review',post({reviewed:true,paid:false,erid:'StageErid',version:2},moderator)))
  assert.ok(published.review.publicId)
  const marketPath='/api/market/offers/'+published.review.publicId
  assert.equal((await app.request(marketPath)).status,200)
  const responses=async(cookie:string,days=7)=>await responseJson<MarketResponseReport>(await api.request(`/statistics/responses?days=${days}`,{headers:{cookie}}))
  const act=(kind:string,eventId=crypto.randomUUID())=>app.request(marketPath+'/actions',post({kind,eventId}))
  const expose=(exposureId:string,placement:string,clicked:boolean)=>app.request(marketPath+'/exposure',post({exposureId,placement,clicked}))
  const exposureId=crypto.randomUUID()
  assert.equal((await expose(exposureId,'landing',true)).status,400)
  // Rows saved by the former landing integration must not affect the market report.
  db.prepare("insert into market_exposures values(?,?,'landing',?,1)").run(id,crypto.randomUUID(),Date.now())
  assert.equal((await expose(exposureId,'market',true)).status,200)
  assert.equal((await expose(exposureId,'market',false)).status,200)
  assert.equal((await expose(exposureId,'market',true)).status,200)
  assert.equal((await expose(crypto.randomUUID(),'market',false)).status,200)
  assert.equal((await expose(crypto.randomUUID(),'unknown',false)).status,400)
  assert.equal((await expose('broken','market',false)).status,400)
  const key=crypto.randomUUID()
  assert.equal((await act('open',key)).status,200)
  assert.equal((await act('open',key)).status,200)
  for(const kind of ['reveal','site','route'])assert.equal((await act(kind)).status,200)
  assert.equal((await act('unknown')).status,400)
  const counts=(await responses(owner)).items.find((item:{id:string})=>item.id===id)
  assert.ok(counts)
  assert.equal(counts.hasWebsite,true)
  assert.equal('website' in counts,false)
  assert.deepEqual([counts.opens,counts.reveals,counts.sites,counts.routes],[1,1,1,1])
  const legacy = counts as { landingShows: number; landingClicks: number }
  assert.deepEqual([legacy.landingShows, legacy.landingClicks, counts.marketShows, counts.marketClicks], [0, 0, 2, 1])
  assert.equal((await responses(owner)).daily.reduce((n:number,d:{clicks:number})=>n+d.clicks,0),3)
  assert.deepEqual((await responses(stranger)).daily,[])
  const requestPeriod = async (query: string, cookie = owner) =>
    await responseJson<MarketResponseReport>(await api.request('/statistics/responses?' + query, { headers: { cookie } }))
  const hourly = await requestPeriod('days=1&compare=1')
  const day = new Date(hourly.today * 86400000).toISOString().slice(0,10)
  assert.equal(hourly.startAt, periodStart(1))
  assert.equal(hourly.comparison?.endAt, hourly.endAt - 86400000)
  assert.deepEqual((await requestPeriod('from=' + day + '&to=' + day)).series, hourly.series)
  assert.equal(hourly.series.reduce((sum, p) => sum + p.marketShows, 0), 2)
  assert.equal(hourly.series.reduce((sum, p) => sum + p.marketClicks, 0), 1)
  assert.ok(hourly.series.every(p => p.index >= 0 && p.index < 24 && p.id === id))
  assert.deepEqual((await requestPeriod('days=1&compare=1', stranger)).series, [])
  for (const query of ['from=2025-02-29&to=2025-03-01','from=2025-01-01&to=2025-04-01','to=' + day,
    'from=2025-01-01&to=2024-12-31','from=2099-12-01&to=2099-12-01','days=1&from=' + day + '&to=' + day,'compare=2']) {
    assert.equal((await api.request('/statistics/responses?' + query, { headers: { cookie: owner } })).status, 400)
  }
  const observedAt=db.prepare("update market_exposures set seen_at=? where submission_id=? and placement='market'")
  for(const days of [7,30,90]){
    const midnight=periodStart(days,Date.now())
    observedAt.run(midnight-1,id)
    assert.equal((await responses(owner,days)).items[0].marketShows,0)
    if(days<90)assert.equal((await responses(owner,90)).items[0].marketShows,2)
    observedAt.run(midnight,id)
    const row=(await responses(owner,days)).items[0]
    assert.deepEqual([row.marketShows,row.marketClicks],[2,1])
  }
  assert.deepEqual((await responses(stranger)).items,[])
  assert.equal((await api.request('/statistics/responses?days=7')).status,401)
  assert.equal((await api.request('/statistics/responses?days=2',{headers:{cookie:owner}})).status,400)
  db.prepare("update market_actions set occurred_at=occurred_at-8*86400000 where submission_id=? and kind='site'").run(id)
  assert.equal((await responses(owner)).items[0].sites,0)
  assert.equal((await responses(owner,30)).items[0].sites,1)
  const comparison = (await requestPeriod('days=7&compare=1')).comparison
  assert.equal(comparison?.series.find(point => point.sites)?.index, 5)
  assert.equal(comparison.items.find(row => row.id === id)?.sites, 1)
  assert.deepEqual((await requestPeriod('days=7&compare=1', stranger)).comparison?.series, [])
  for(const [version,status] of [[3,'stopped'],[4,'published'],[5,'archived'],[6,'review']] as const){
    assert.equal((await move(status,version)).status,200)
    assert.equal((await board()).status,status)
    assert.equal((await responseJson<Receipt>(await api.request('/campaigns/'+id,{headers:{cookie:owner}}))).status,status)
    assert.equal((await app.request(marketPath)).status,status==='published'?200:404)
  }
  assert.equal((await expose(crypto.randomUUID(),'market',false)).status,404)
  assert.equal((await act('open')).status,404)
  assert.equal((await responses(owner)).items[0].opens,1)
  assert.equal((await cards()).some(c=>c.id===before[0].id),false)
  const overview=async(cookie:string)=>await responseJson<DashboardOverview>(await api.request('/dashboard',{headers:{cookie}}))
  assert.equal('funnel' in (await overview(owner)),false)
  assert.equal('funnel' in (await overview(stranger)),false)
  const visits=await stageCounts()
  for (const stage of ['contract','review','published','stopped','archived']) assert.equal(visits[stage],(baseline[stage]??0)+1)
  assert.equal(visits.authorization,baseline.authorization)
  const feed=await notices(owner)
  assert.equal(feed.unread,7)
  assert.equal(feed.items[0].fromStage,'archived')
  assert.equal(feed.items[0].toStage,'review')
  assert.equal(feed.items[0].id,id)
  assert.deepEqual((await notices(stranger)).items,[])
  await api.request('/notifications/read',post({through:feed.items[0].eventId},stranger))
  assert.equal((await notices(owner)).unread,7)
  await api.request('/notifications/read',post({through:feed.items[1].eventId},owner))
  assert.equal((await notices(owner)).unread,1)
  await api.request('/notifications/read',post({through:feed.items[0].eventId},owner))
  assert.equal((await notices(owner)).unread,0)
  const older=await responseJson<components['schemas']['CampaignNotifications']>(await api.request(`/notifications?before=${feed.items[1].eventId}`,{headers:{cookie:owner}}))
  assert.deepEqual(older.items,feed.items.slice(2))
  const another=await api.request('/campaigns',post({inn:profile.inn,key:signedContract('stage-owner@example.test'),promo},owner))
  assert.equal(another.status,201)
  const later=await stageCounts()
  assert.equal(later.authorization,visits.authorization)
  assert.ok(visits.contract !== undefined && visits.review !== undefined)
  assert.equal(later.contract,visits.contract+1)
  assert.equal(later.review,visits.review+1)
  assert.equal((await cards()).filter(c=>c.email==='stage-owner@example.test' && c.kind==='client').length,0)
  assert.equal(db.prepare('select count(*) n from campaign_stage_events where submission_id=? and employee=? and recipient=?').get(id,employee,'stage-owner@example.test')!.n,7)
})

void test('TC19 / R7.5. Без закрытых реквизитов оператора новая версия не заменяет сохранённый PDF',async t=>{
  const owner=await login('operator-file@example.test'),path='/contracts/'+randomUUID()
  await api.request('/company',post(profile,owner))
  const prepare=(version:number)=>api.request(path,post({inn:profile.inn,details:contractDetails,version,operator:demoContractOperator},owner))
  const download=()=>api.request(path+'/pdf',{headers:{cookie:owner}})
  assert.equal((await prepare(0)).status,200)
  const original=await (await download()).arrayBuffer()
  const invalidFile=join(testDir,'invalid-operator.json')
  t.after(()=>{process.env.CONTRACT_OPERATOR_FILE=operatorFile})
  process.env.CONTRACT_OPERATOR_FILE=invalidFile
  for(const value of [undefined,'{',JSON.stringify({...demoContractOperator,signer:''}),JSON.stringify({...demoContractOperator,bik:'123'})]){
    if(value!==undefined)writeFileSync(invalidFile,value)
    const response=await prepare(1)
    assert.equal(response.status,503)
    assert.deepEqual(await response.json(),{message:'Сейчас не удаётся сформировать договор. Попробуйте позже.'})
    assert.deepEqual(await (await download()).arrayBuffer(),original)
  }
  writeFileSync(invalidFile,JSON.stringify(demoContractOperator))
  assert.equal((await prepare(1)).status,200)
})

void test('contract versions, PDF, owner email and manual signature govern handoff to moderation',async()=>{
  const email='contract-owner@example.test', owner=await login(email), other=await login('contract-other@example.test')
  const employee='signature-staff@example.test'
  db.prepare('insert into v4_staff_members values (?,?,?)').run(employee,Date.now(),'fixture')
  const manager=await login(employee), id=randomUUID(), path='/contracts/'+id
  await api.request('/company',post(profile,owner))
  const legacy=await api.request('/contracts/'+signedContract(email),{headers:{cookie:owner}})
  assert.equal((await responseJson<ContractRecord>(legacy)).partnerIsRightsHolder,false)
  const details={...contractDetails,legalName:'ООО «Партнёр»'}
  const {PDFDocument}=await import('pdf-lib')
  const annex=await PDFDocument.create();annex.addPage()
  const attachment={name:'карточка.pdf',type:'application/pdf',base64:Buffer.from(await annex.save()).toString('base64')}
  const prepared=await api.request(path,post({inn:profile.inn,details,attachment,version:0},owner))
  assert.equal(prepared.status,200)
  const first=await responseJson<ContractRecord>(prepared)
  const boardCards=async()=>responseJson<BoardCard[]>(await staff.request('/board',{headers:{cookie:manager}}))
  const standalone=(await boardCards()).find(card=>card.id===first.id)
  assert.equal(standalone?.kind,'contract')
  assert.ok(standalone)
  assert.equal('milestone' in standalone,false)
  assert.equal('channel' in standalone,false)
  assert.equal(first.signedAt,null)
  assert.equal(first.partnerIsRightsHolder,false)
  assert.equal((await api.request(path+'/pdf',{headers:{cookie:other}})).status,404)
  assert.equal((await api.request(path+'/email',post({},other))).status,404)
  const firstPdf=await (await api.request(path+'/pdf',{headers:{cookie:owner}})).arrayBuffer()
  assert.equal((await PDFDocument.load(firstPdf)).getPageCount(),20)
  const staffPdf=await staff.request(path+'/pdf?version=1&view=inline',{headers:{cookie:manager}})
  assert.match(staffPdf.headers.get('content-disposition')??'',/^inline/)
  assert.deepEqual(Buffer.from(await staffPdf.arrayBuffer()),Buffer.from(firstPdf))
  assert.equal((await api.request(path,post({inn:profile.inn,details,version:1},owner))).status,200)
  assert.equal((await api.request(path+'/pdf?version=1',{headers:{cookie:owner}})).status,409)
  assert.equal((await api.request(path+'/email',post({version:1},owner))).status,409)
  assert.equal((await staff.request(path+'/email',post({version:1},manager))).status,409)
  assert.equal((await staff.request(path+'/confirm',post({version:1},manager))).status,409)
  const upload=(version:number,file:object,cookie=owner)=>api.request(path+'/signed-copy',post({version,file},cookie))
  assert.equal((await upload(2,attachment)).status,409)
  const payload={key:id,inn:profile.inn,promo}
  assert.equal((await api.request('/campaigns',post({...payload,accepted:true},owner))).status,422)
  assert.equal((await api.request('/campaigns',post({...payload,awaitSignature:true},other))).status,422)
  const waiting=await api.request('/campaigns',post({...payload,awaitSignature:true},owner))
  assert.equal(waiting.status,201)
  const campaign=(await responseJson<MvpAccepted>(waiting)).id
  const read = async () => responseJson<Receipt>(await api.request('/campaigns/'+campaign,{headers:{cookie:owner}}))
  assert.equal((await read()).status,'contract')
  assert.equal((await boardCards()).find(card=>card.id===campaign)?.milestone,'received')
  assert.equal((await api.request(path,post({inn:profile.inn,details,version:2},owner))).status,409)
  assert.equal((await staff.request('/submissions/'+campaign+'/stage',post({status:'review',version:0},manager))).status,422)
  assert.equal((await staff.request(path+'/confirm',post({version:2},owner))).status,401)
  const signedCopy=path+'/signed-copy?version=2'
  assert.equal((await staff.request(signedCopy,{headers:{cookie:manager}})).status,404)
  assert.equal((await upload(2,attachment,other)).status,404)
  assert.equal((await upload(1,attachment)).status,409)
  assert.equal((await upload(2,{...attachment,type:'image/png'})).status,422)
  const signedPdf={...attachment,name:'подписанный договор.pdf'}
  const uploaded=await upload(2,signedPdf)
  assert.equal(uploaded.status,200)
  const uploadedRecord=await responseJson<ContractRecord & {signedCopyAt:number}>(uploaded)
  assert.equal(uploadedRecord.signedCopyName,signedPdf.name)
  const replaced=await upload(2,{...signedPdf,name:'договор.pdf'})
  assert.equal(replaced.status,200)
  const replacedRecord=await responseJson<ContractRecord & {signedCopyAt:number}>(replaced)
  assert.ok(replacedRecord.signedCopyAt>uploadedRecord.signedCopyAt)
  const pending=await read()
  assert.equal(pending.status,'contract')
  assert.ok(pending.contract)
  assert.equal(pending.contract.signedAt,null)
  assert.equal(pending.contract.signedCopyName,'договор.pdf')
  assert.equal((await staff.request(signedCopy,{headers:{cookie:other}})).status,401)
  assert.equal((await staff.request(path+'/signed-copy?version=1',{headers:{cookie:manager}})).status,409)
  const download=await staff.request(signedCopy,{headers:{cookie:manager}})
  assert.equal(download.status,200)
  assert.match(download.headers.get('content-disposition')??'',/^attachment/)
  assert.deepEqual(Buffer.from(await download.arrayBuffer()),Buffer.from(signedPdf.base64,'base64'))
  assert.equal((await staff.request(path+'/confirm',post({version:2,signedCopyAt:uploadedRecord.signedCopyAt},manager))).status,409)
  assert.equal((await staff.request(path+'/confirm',post({version:2,signedCopyAt:replacedRecord.signedCopyAt},manager))).status,200)
  const after=await read()
  assert.equal(after.status,'review')
  assert.ok(after.contract?.signedAt)
  assert.equal((await boardCards()).find(card=>card.id===campaign)?.milestone,'signed')
  assert.equal((await upload(2,signedPdf)).status,409)
  assert.equal((await staff.request(signedCopy,{headers:{cookie:manager}})).status,200)
  assert.equal((await staff.request(path+'/confirm',post({version:2},manager))).status,200)
  assert.equal(db.prepare('select count(*) n from campaign_stage_events where submission_id=?').get(campaign)?.n,1)
  assert.equal((await api.request('/campaigns',post({...payload,promo:{...promo,code:'ANOTHER'}},owner))).status,409)
})

void test('a repeated campaign reuses only the permitted signed version for the same partner and company',async()=>{
  const email='repeat-owner@example.test', owner=await login(email), other=await login('repeat-other@example.test')
  const employee='reuse-staff@example.test'
  db.prepare('insert into v4_staff_members values (?,?,?)').run(employee,Date.now(),'fixture')
  const manager=await login(employee)
  await api.request('/company',post(profile,owner))
  await api.request('/company',post(profile,other))
  const candidate=(cookie=owner)=>api.request('/contracts/reusable',{headers:{cookie}})
  const submit=(body:object,cookie=owner)=>api.request('/campaigns',post({inn:profile.inn,promo,...body},cookie))
  const confirm=(id:string,version:number,reusable:unknown,cookie=manager)=>
    staff.request('/contracts/'+id+'/confirm',post({version,reusable},cookie))
  assert.equal((await candidate('')).status,401)
  const legacy=signedContract(email)
  assert.equal((await submit({key:legacy})).status,201)
  assert.equal((await confirm(legacy,1,true)).status,200)
  assert.equal(await (await candidate()).json(),null)
  assert.equal((await submit({key:randomUUID(),reusableContract:{id:legacy,version:1}})).status,422)

  const original=randomUUID(), version=2, company='ООО Договор'
  db.prepare('insert into campaign_contracts(id,email,inn,company,created_at,version) values (?,?,?,?,?,?)')
    .run(original,email,profile.inn,company,Date.now(),version)
  const first=await submit({key:original,awaitSignature:true})
  assert.equal(first.status,201)
  const {id:firstId}=await responseJson<MvpAccepted>(first)
  const reference={id:original,version}
  const submitReuse=(data:object={},cookie=owner)=>submit({key:randomUUID(),reusableContract:reference,...data},cookie)
  assert.equal((await submitReuse()).status,422)
  assert.equal((await confirm(original,1,true)).status,409)
  assert.equal((await confirm(original,version,'true')).status,422)
  assert.equal((await confirm(original,version,true,owner)).status,401)
  const approved=await confirm(original,version,true)
  assert.equal(approved.status,200)
  const signed=await responseJson<ContractRecord>(approved)
  assert.equal(signed.reusable,true)
  assert.equal((await responseJson<ContractRecord>(await confirm(original,version,false))).reusable,true)
  const reusable=await responseJson<ContractRecord>(await candidate())
  assert.deepEqual({id:reusable.id,version:reusable.version,by:reusable.signedBy},{id:original,version,by:null})
  assert.equal(await (await candidate(other)).json(),null)
  assert.equal((await submitReuse({},other)).status,422)

  const anotherCompany={...profile,inn:'0000000018'}
  await api.request('/company',post(anotherCompany,owner))
  assert.equal(await (await candidate()).json(),null)
  assert.equal((await submitReuse({inn:anotherCompany.inn})).status,422)
  await api.request('/company',post(profile,owner))
  assert.equal((await submitReuse({reusableContract:{...reference,version:1}})).status,422)
  assert.equal((await submitReuse({reusableContract:null})).status,422)

  const key=randomUUID(), data={promo,step:3,sourceReady:true,adReviewed:true,audienceReviewed:true}
  const saveDraft=(version:number)=>api.request('/drafts/'+key,post({version,data},owner))
  assert.equal((await saveDraft(0)).status,200)
  assert.equal((await submitReuse({key,draftVersion:0})).status,409)
  const [a,b]=await Promise.all([submitReuse({key,draftVersion:1}),submitReuse({key,draftVersion:1})])
  assert.deepEqual([a.status,b.status].sort(),[200,201])
  const [result,retry]=await Promise.all([responseJson<MvpAccepted>(a),responseJson<MvpAccepted>(b)])
  assert.equal(result.id,retry.id)
  assert.equal((await submitReuse({key,promo:{...promo,code:'NEXT20'}})).status,409)
  assert.equal(await (await api.request('/drafts/'+key,{headers:{cookie:owner}})).json(),null)
  const reopen=(cookie:string)=>api.request('/drafts/'+key+'?includeSubmission=true',{headers:{cookie}})
  assert.deepEqual(await (await reopen(owner)).json(),{submissionId:result.id})
  assert.equal(await (await reopen(other)).json(),null)
  assert.equal((await api.request('/contracts/'+key,post({inn:profile.inn,version:0},owner))).status,409)
  assert.equal((await saveDraft(0)).status,409)
  assert.equal(db.prepare('select count(*) n from campaign_contracts where id in (?,?)').get(original,key)?.n,1)
  assert.equal(db.prepare('select contract_id from campaign_contract_reuses where submission_id=?').get(result.id)?.contract_id,original)

  const receiptPath='/campaigns/'+result.id, staffPath='/submissions/'+result.id
  const receipt=await responseJson<Receipt>(await api.request(receiptPath,{headers:{cookie:owner}}))
  assert.equal(receipt.status,'review')
  assert.equal(receipt.approved,false)
  assert.equal(receipt.paid,false)
  assert.ok(receipt.contract)
  assert.equal(receipt.contract.id,original)
  assert.equal(receipt.contract.submissionId,firstId)
  assert.equal(receipt.contract.signedAt,signed.signedAt)
  assert.equal(receipt.contract.signedBy,null)
  assert.equal(receipt.contract.reused,true)
  const detail=await responseJson<V4Submission>(await staff.request(staffPath,{headers:{cookie:manager}}))
  assert.ok(detail.contract)
  assert.equal(detail.contract.signedBy,employee)
  assert.equal(detail.contract.reused,true)

  const milestone=async()=>{
    const cards=(await responseJson<BoardCard[]>(await staff.request('/board',{headers:{cookie:manager}}))).filter(card=>card.id===result.id)
    assert.equal(cards.length,1)
    return cards[0].milestone
  }
  const review=(paid:boolean,reviewVersion:number)=>staff.request(staffPath+'/review',
    post({reviewed:true,paid,erid:'Repeat1',version:reviewVersion},manager))
  assert.equal(await milestone(),'signed')
  db.prepare('update campaign_contract_reuses set contract_version=1 where submission_id=?').run(result.id)
  assert.equal(await milestone(),'received')
  assert.equal((await review(true,0)).status,422)
  db.prepare('update campaign_contract_reuses set contract_version=? where submission_id=?').run(version,result.id)
  db.prepare(`insert into market_publications
    (submission_id,public_id,reviewed,paid,erid,version,updated_by,updated_at,until_day) values (?,?,1,0,'Repeat1',1,?,?,?)`)
    .run(result.id,randomUUID(),'fixture',Date.now(),promo.till)
  assert.equal(await milestone(),'verified')
  const paid=await responseJson<ReviewResponse>(await review(true,1))
  assert.equal(paid.review.paid,true)
  assert.equal(paid.review.publicId,null)
  assert.equal(await milestone(),'verified')
  const published=await staff.request(staffPath+'/stage',post({status:'published',version:2},manager))
  assert.equal(published.status,200)
  assert.equal(await milestone(),'published')
  const {review:{publicId}}=await responseJson<ReviewResponse>(published)
  assert.ok(publicId)
  const card=await responseJson<MarketOffer>(await app.request('/api/market/offers/'+publicId))
  assert.equal(card.name,company)
  const publishedReceipt=await responseJson<Receipt>(await api.request(receiptPath,{headers:{cookie:owner}}))
  assert.equal(publishedReceipt.status,'published')
  assert.equal(publishedReceipt.approved,true)
  assert.equal(publishedReceipt.paid,true)
})
