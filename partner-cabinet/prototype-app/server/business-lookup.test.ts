import { responseJson } from './test-response.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createAutocomplete } from './autocomplete.ts'
import { innError, phoneError, formatPhone, normalizeBusinessWebsite, offerSuggestion, offerTheme } from '../shared/campaign-business.ts'
type LookupResult = { profile: import('../shared/campaign-business.ts').BusinessProfile & { points?: unknown; phone?: unknown } }
const call = (app: ReturnType<typeof createAutocomplete>, inn = '7707083893') => app.request('/api/autocomplete/inn', {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({inn})})

void test('checks both INN lengths and control digits, phones and offer context',()=>{
  assert.equal(innError('7707083893'),'')
  assert.equal(innError('500100732259'),'')
  for(const value of ['','7707083894','500100732258','0000000000','123','abcdefghij']) assert.ok(innError(value),value)
  for(const value of ['+7 (999) 123-45-67','8 999 123 45 67','74951234567']) assert.equal(phoneError(value),'')
  for(const value of ['', '+1 999 123 4567','+7 999 123 45', '+7 000 000 0000','call 79991234567']) assert.ok(phoneError(value),value)
  assert.equal(formatPhone('89991234567'),'+7 (999) 123-45-67')
  assert.match(offerSuggestion({name:'Мой сервис',category:'автосервис'}),/авто/)
  assert.doesNotMatch(offerSuggestion({name:'Школа',category:'обучение'}),/скидк|подар|кофе|%/i)
  assert.equal(offerTheme('автосервис').cat, 'auto')
  assert.equal(offerTheme('кофейня').cat, 'food')
  assert.equal(normalizeBusinessWebsite('example.test'), 'https://example.test/')
  for (const site of ['https://user:pass@example.test', 'javascript:alert(1)', 'https://example.test x']) assert.equal(normalizeBusinessWebsite(site), '')
})

void test('invalid input and unavailable service never return invented profiles',async()=>{
  let calls=0
  const app=createAutocomplete({token:()=>undefined,request:()=>{calls++;return Promise.reject(Error())}})
  assert.equal((await call(app,'7707083894')).status,400)
  assert.equal((await call(app)).status,503)
  assert.equal(calls,0)
  assert.equal((await app.request('/api/autocomplete/inn',{method:'POST',body:'bad json'})).status,400)
})

void test('lookup maps verified matching business and keeps registered address separate',async()=>{
  const app=createAutocomplete({token:()=> 'test-key',request:async(url,init)=>{
    assert.equal(url,'https://suggestions.dadata.ru/suggestions/api/4_1/rs/findById/party')
    assert.deepEqual(JSON.parse(init!.body as string),{query:'7707083893',branch_type:'MAIN',count:1})
    assert.equal(new Headers(init!.headers).get('Authorization'), 'Token test-key')
    assert.equal(new Headers(init!.headers).has('X-Secret'), false)
    return Promise.resolve(Response.json({suggestions:[{data:{inn:'7707083893',name:{short_with_opf:'ООО Пример'},state:{status:'ACTIVE'},okved:'56.10',address:{value:'г Москва, ул Примерная, 1',data:{city:'Москва'}}}}]}))
  }})
  const response=await call(app); assert.equal(response.status,200)
  const body=await responseJson<LookupResult>(response)
  assert.equal(body.profile.name,'ООО Пример');assert.equal(body.profile.category,'кафе и рестораны')
  assert.equal(body.profile.registeredAddress,'г Москва, ул Примерная, 1')
  assert.equal(body.profile.points,undefined);assert.equal(body.profile.phone,undefined)
})

void test('Autocomplete prefers the named main activity and returns a valid optional website', async () => {
  const app = createAutocomplete({ token: () => 'test-key', request: () => Promise.resolve(Response.json({ suggestions: [{
    data: {
      inn: '7707083893', name: { short_with_opf: 'ООО Пример' }, state: { status: 'ACTIVE' }, okved: '96.02',
      okveds: [
        { main: false, code: '56.10', name: 'Кафе' },
        { main: true, code: '96.02', name: 'Услуги парикмахерских и салонов красоты' },
      ],
      sites: [{ data: { domain: 'javascript:alert(1)' } }, { data: { domain: 'example.test' } }],
    },
  }] })) })
  const response = await call(app)
  assert.equal(response.status, 200)
  const { profile } = await responseJson<LookupResult>(response)
  assert.equal(profile.category, 'Услуги парикмахерских и салонов красоты')
  assert.equal(profile.website, 'https://example.test/')
})

void test('Autocomplete supports an individual entrepreneur with the provider display name', async () => {
  const inn = '500100732259'
  const app = createAutocomplete({ token: () => 'test-key', request: async (_url, init) => {
    assert.deepEqual(JSON.parse(init!.body as string), { query: inn, type: 'INDIVIDUAL', count: 1 })
    return Promise.resolve(Response.json({ suggestions: [{ value: 'ИП Пример', data: { inn, state: { status: 'ACTIVE' } } }] }))
  } })
  const response = await call(app, inn)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.deepEqual((await responseJson<LookupResult>(response)).profile, {
    inn, name: 'ИП Пример', category: '', city: '', registeredAddress: '', source: 'dadata',
  })
})

void test('no result, inactive business, wrong company and upstream failure are distinct from success',async()=>{
  for(const [body,status] of [
    [{suggestions:[]},404],
    [{suggestions:[{data:{inn:'7707083893',name:{short_with_opf:'Компания'},state:{status:'LIQUIDATED'}}}]},409],
    [{suggestions:[{data:{inn:'other',name:{short_with_opf:'Компания'}}}]},502],
    [{invalid:true},502],
  ] as const) {
    const app=createAutocomplete({token:()=> 'test',request:()=>Promise.resolve(Response.json(body))})
    assert.equal((await call(app)).status,status)
  }
  const app=createAutocomplete({token:()=> 'test',request:()=>Promise.reject(Error('timeout'))})
  assert.equal((await call(app)).status,502)
})
