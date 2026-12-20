// Из prototype-app: node --test scripts/campaign-submission.e2e.mjs
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { chromium } from 'playwright'
import { createServer } from 'vite'

test('Повторная отправка из черновика до и после приёма кампании', {timeout:70_000}, async t=>{
  process.env.DB_PATH=':memory:'
  const {createMvp}=await import('../server/mvp.ts')
  const {db}=await import('../server/db.ts')
  const email='submission-owner@example.test'
  const profile={inn:'7707083893',company:'Кофейня',addr:'г. Самара, ул. Садовая, д. 18'}
  const otherCompany={inn:'0000000018',company:'Другая кофейня',addr:'г. Самара'}
  let code
  const app=new Hono().route('/api/mvp',createMvp(async (_,value)=>{code=value}))
  const server=serve({fetch:app.fetch,hostname:'127.0.0.1',port:0})
  t.after(()=>{server.closeAllConnections();server.close()})
  await once(server,'listening')
  const cacheDir=await mkdtemp(join(tmpdir(),'mvp-submission-vite-'))
  t.after(()=>rm(cacheDir,{recursive:true,force:true}))
  const vite=await createServer({cacheDir,envFile:false,logLevel:'error',server:{
    host:'127.0.0.1',port:0,watch:null,hmr:false,proxy:{'/api':'http://127.0.0.1:'+server.address().port},
  }})
  await vite.listen()
  t.after(()=>vite.close())
  const base='http://127.0.0.1:'+vite.httpServer.address().port
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
  t.after(()=>browser.close())
  const context=await browser.newContext({reducedMotion:'reduce'})
  await context.route('**/*',route=>{
    const url=new URL(route.request().url())
    return url.origin===base?route.continue():route.abort()
  })
  const post=async(path,data)=>{
    const response=await context.request.post(base+'/api/mvp'+path,{data})
    assert.ok(response.ok(),await response.text())
    return response.json()
  }
  const {challenge}=await post('/code',{email})
  await post('/verify',{email,challenge,code})
  await post('/company',otherCompany)
  await post('/company',profile)
  const promo={cond:'На капучино',off:'20',code:'RETRY20',site:'https://shop.example.test',
    till:'2099-12-01',design:'plain',online:true,mode:'auto'}
  async function draft(data={}) {
    const id=randomUUID()
    await post('/drafts/'+id,{version:0,data:{promo,step:3,sourceReady:true,adReviewed:true,audienceReviewed:true,...data}})
    return id
  }
  const count=()=>db.prepare('select count(*) n from v4_submissions').get().n
  const id=await draft()
  db.prepare('insert into campaign_contracts(id,email,inn,company,created_at) values (?,?,?,?,?)')
    .run(id,email,profile.inn,profile.company,Date.now())
  const path='/app/campaigns/new?draft='+id
  const page=await context.newPage()
  page.setDefaultTimeout(12_000)
  const send=page.getByRole('button',{name:'Отправить кампанию',exact:true})
  const check=page.getByRole('button',{name:'Проверить статус',exact:true})
  await page.goto(base+path)
  await page.getByText('Сохранено',{exact:true}).waitFor()
  const campaignApi=base+'/api/mvp/campaigns'
  await page.route(campaignApi,route=>route.abort(),{times:1})
  await send.click()
  await check.waitFor()
  assert.ok(await send.isDisabled())
  assert.equal(await page.getByText('Failed to fetch',{exact:true}).count(),0)
  assert.equal(count(),0)
  await page.getByRole('button',{name:'1. Предложение',exact:true}).click()
  await page.getByLabel('Заголовок предложения').fill('На любой капучино')
  await check.waitFor()

  await page.route('**/api/mvp/drafts/'+id+'?includeSubmission=true',route=>route.abort(),{times:1})
  await check.click()
  await page.getByText('Статус пока неизвестен.',{exact:false}).waitFor()
  await check.click()
  await page.getByText('Кампания ещё не поступила.',{exact:false}).waitFor()
  assert.equal(await page.getByLabel('Заголовок предложения').inputValue(),'На любой капучино')
  await page.getByRole('button',{name:'2. Оформление',exact:true}).click()
  assert.equal(count(),0)

  let responseId, requests=0
  await page.route(campaignApi,async route=>{
    requests++
    const response=await route.fetch()
    assert.equal(response.status(),201)
    responseId=(await response.json()).id
    await route.abort()
  })
  await send.evaluate(button=>{button.click();button.click()})
  await check.waitFor()
  assert.equal(count(),1)
  assert.equal(requests,1)
  assert.equal(await page.getByText('Failed to fetch',{exact:true}).count(),0)
  assert.equal(await page.getByLabel('Загрузить подписанный договор').count(),0)
  const second=await context.newPage()
  await second.goto(base+path)
  await second.waitForURL(base+'/app/campaigns/'+responseId)
  await check.click()
  await page.waitForURL(base+'/app/campaigns/'+responseId)
  await page.unroute(campaignApi)
  assert.equal(count(),1)
  assert.equal(requests,1)

  // Менеджер подтвердил договор и разрешил использовать его повторно.
  db.prepare('update campaign_contracts set signed_at=? where id=?').run(Date.now(),id)
  db.prepare('insert into campaign_contract_reuse_permissions values (?,1)').run(id)
  const otherId=await draft({step:1})
  await page.goto(base+'/app/campaigns/new?draft='+otherId)
  await page.getByText('По действующему договору',{exact:true}).waitFor()
  await page.route(campaignApi,route=>route.abort(),{times:1})
  await send.click()
  await check.waitFor()
  const selectCompany=page.getByRole('combobox',{name:'Организация для предложения'})
  async function select(inn) {
    await selectCompany.click()
    await page.getByRole('option').filter({hasText:inn}).click()
    await selectCompany.filter({hasText:inn}).waitFor()
    await check.waitFor()
  }
  await select(otherCompany.inn)
  await select(profile.inn)
  await check.click()
  await page.getByText('Кампания ещё не поступила.',{exact:false}).waitFor()
  await send.click()
  await page.waitForURL(url=>/^\/app\/campaigns\/[a-f0-9-]{36}$/i.test(url.pathname))
  const repeat=new URL(page.url()).pathname.split('/').pop()
  assert.notEqual(repeat,responseId)
  await page.getByText('Кампания принята. Началась модерация.',{exact:true}).waitFor()
  assert.equal(db.prepare('select contract_id from campaign_contract_reuses where submission_id=?').get(repeat).contract_id,id)
  // Совпадение промокода не связывает самостоятельные черновики.
  assert.equal(count(),2)

  const fields={legalName:'ООО Кофейня',kpp:'770101001',ogrn:'1027700132195',legalAddress:profile.addr,
    signer:'Анна Иванова',signerRole:'Директор',bank:'Банк',bik:'044525225',account:'40702810000000000001',
    correspondentAccount:'30101810000000000001',taxSystem:'УСН'}
  const unfinished=await draft({contractInput:{method:'inn',inn:profile.inn,confirmedInn:profile.inn,fields}})
  await page.goto(base+'/app/campaigns/new?draft='+unfinished)
  await page.route(base+'/api/mvp/contracts/'+unfinished,route=>route.request().method()==='POST'?route.abort():route.continue())
  await send.click()
  await check.waitFor()
  assert.equal(await page.getByText('Failed to fetch',{exact:true}).count(),0)
  await check.click()
  await page.getByText('Кампания ещё не поступила.',{exact:false}).waitFor()
  assert.ok(await send.isEnabled())
  assert.equal(count(),2)
})
