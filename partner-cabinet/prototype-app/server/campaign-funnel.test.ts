import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { BoardCard } from '../shared/cabinet-dashboard.ts'
import type { ContractRecord } from '../shared/campaign-contract.ts'
import type { Promo } from '../shared/mvp-promo.ts'
import { responseJson } from './test-response.ts'

process.env.DB_PATH = ':memory:'
const { db } = await import('./db.ts')
const { createMvp } = await import('./mvp.ts')
const { createV4Staff } = await import('./v4-staff.ts')

void test('воронка учитывает приём, первую загрузку и прохождение модерации по кампании', async t=>{
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  let code=''
  const capture=(_email:string,value:string)=>{ code=value;return Promise.resolve() }
  const api=createMvp(capture)
  const staff=createV4Staff({addresses:[]},capture,()=>now)
  const employee='moderator@example.test', email='partner@example.test'
  db.prepare('insert into v4_staff_members values (?,?,?)').run(employee,now,'fixture')
  const post=(body:object,cookie='')=>({
    method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(body),
  })
  async function login(email:string) {
    const {challenge}=await responseJson<{challenge:string}>(await api.request('/code',post({email})))
    const response=await api.request('/verify',post({email,challenge,code}))
    assert.equal(response.status,200)
    return response.headers.get('Set-Cookie')!.split(';')[0]
  }
  const owner=await login(email), manager=await login(employee)
  const board=async()=>responseJson<BoardCard[]>(await staff.request('/board',{headers:{cookie:manager}}))
  const card=async(id:string)=>(await board()).find(row=>row.id===id)
  const profile={inn:'7707083893',company:'Магазин',addr:'Москва, ул. Первая, 12'}
  const promo={
    code:'FNL20',off:'20',cond:'на первую покупку',site:'shop.example.test',till:'2099-07-01',
    fee:'9',check:'2500',via:'постбэк',design:'coffee-teal.png',
    addresses:[profile.addr],online:false,mode:'manual',area:'весь город',city:'Москва',
  } satisfies Promo
  assert.equal((await api.request('/company',post(profile,owner))).status,200)
  function prepareContract(){
    const id=randomUUID()
    db.prepare('insert into campaign_contracts(id,email,inn,company,created_at) values (?,?,?,?,?)')
      .run(id,email,profile.inn,profile.company,now)
    return id
  }
  const submit=(key:string,reusableContract?:object)=>api.request('/campaigns',
    post({key,inn:profile.inn,promo,awaitSignature:true,reusableContract},owner))
  const upload=(contract:string,name:string,type='image/png')=>api.request('/contracts/'+contract+'/signed-copy',post({version:1,
    file:{name,type,base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yFYcAAAAASUVORK5CYII='}},owner))
  const confirm=(contract:string,signedCopyAt:number|null)=>staff.request('/contracts/'+contract+'/confirm',
    post({version:1,signedCopyAt,reusable:true},manager))
  const blank={hasSignedCopy:false,reachedReview:false,firstUploadAt:null,confirmedAt:null}
  const contract=prepareContract()
  assert.equal((await card(contract))?.intake,undefined)
  assert.equal((await staff.request('/board',{headers:{cookie:owner}})).status,401)
  const accepted=await submit(contract)
  assert.equal(accepted.status,201)
  const {id}=await responseJson<{id:string}>(accepted)
  assert.deepEqual(await responseJson(await submit(contract)),{id,created:false})
  assert.equal((await board()).filter(row=>row.kind==='campaign').length,1)
  assert.deepEqual((await card(id))?.intake,blank)
  assert.equal((await upload(contract,'ошибка.pdf','application/pdf')).status,422)
  assert.deepEqual((await card(id))?.intake,blank)

  const firstUploadAt=now+=20*60_000
  assert.equal((await upload(contract,'первый.png')).status,200)
  assert.deepEqual((await card(id))?.intake,{...blank,hasSignedCopy:true,firstUploadAt})
  const replacementAt=now+=10*60_000
  const replacement=await responseJson<ContractRecord>(await upload(contract,'замена.png'))
  assert.equal(replacement.signedCopyAt,replacementAt)
  assert.deepEqual((await card(id))?.intake,{...blank,hasSignedCopy:true,firstUploadAt})
  assert.equal((await confirm(contract,firstUploadAt)).status,409)
  const confirmedAt=now+=25*60_000
  assert.equal((await confirm(contract,replacementAt)).status,200)
  const completed={hasSignedCopy:true,reachedReview:true,firstUploadAt,confirmedAt}
  assert.deepEqual((await card(id))?.intake,completed)
  assert.equal((await card(id))?.milestone,'signed')

  const paused=await staff.request('/submissions/'+id+'/stage',post({status:'stopped',version:1},manager))
  assert.equal(paused.status,200)
  assert.deepEqual((await card(id))?.intake,completed)
  const repeated=await submit(randomUUID(),{id:contract,version:1})
  assert.equal(repeated.status,201)
  const reused=await card((await responseJson<{id:string}>(repeated)).id)
  assert.deepEqual(reused?.intake,{...blank,reachedReview:true})
  assert.equal(reused.milestone,'signed')

  const oldContract=prepareContract()
  const legacy=await submit(oldContract)
  const legacyId=(await responseJson<{id:string}>(legacy)).id
  assert.equal((await upload(oldContract,'до обновления.png')).status,200)
  // В старой базе есть копия, но нет сведений о первой загрузке.
  db.prepare('delete from campaign_contract_first_uploads where contract_id=?').run(oldContract)
  assert.equal((await upload(oldContract,'после обновления.png')).status,200)
  assert.deepEqual((await card(legacyId))?.intake,{...blank,hasSignedCopy:true})
})
