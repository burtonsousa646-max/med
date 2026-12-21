import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { progressLabel } from '../shared/cabinet-dashboard.ts'

process.env.DB_PATH = ':memory:'
const { db } = await import('./db.ts')
await import('./market.ts')
const { cabinetList, campaignBoard } = await import('./cabinet-dashboard.ts')
after(() => { db.close() })

void test('Договор и модерация переходят к нужной роли, оплата не меняет очередь до постраничной выборки', () => {
  const email = 'owner@example.test'
  const list = (owner?:string, status='attention') => cabinetList(new URLSearchParams({status}), owner)
  const partner = () => list(email).items.map(row => row.progress)
  const staff = () => list().items.map(row => row.progress)
  db.prepare('insert into mvp_accounts (email) values (?)').run(email)
  const submit = db.prepare('insert into v4_submissions (id,draft_id,digest,data,submitted_at,mail_next_at) values (?,?,?,?,?,0)')
  const stage = db.prepare('insert or replace into campaign_workflow values (?,?)')
  for (let i=0; i<=12; i++) {
    const id = `promo-${i}`
    submit.run(id,id,id,JSON.stringify({email}), Date.now()+i)
    stage.run(id, i===0 ? 'contract' : 'archived')
  }
  db.prepare(`insert into campaign_contracts (id, email, inn, company, created_at, submission_id, version)
    values ('draft',?,'123','Черновик',1,null,1),('current',?,'123','Компания',2,'promo-0',2)`).run(email,email)
  assert.deepEqual(partner(), ['signature'])
  assert.deepEqual(staff(), [])
  assert.equal(list('another@example.test').total, 0)
  assert.equal(list(email, 'signature').total, 1)
  db.exec(`insert into campaign_contract_signed_copies values ('current',1,'signed.pdf','application/pdf',x'25',10)`)
  assert.deepEqual(partner(), ['signature'], 'Старый экземпляр договора нельзя принять за новый')
  db.exec('update campaign_contract_signed_copies set version=2')
  assert.deepEqual(partner(), [])
  assert.deepEqual(staff(), ['signature_review'])
  assert.equal(list(undefined,'contract').items.some(r => r.progress==='signature_review'), true)
  const row = campaignBoard([]).find(item => item.id==='promo-0')!
  assert.equal(row.status, 'contract')
  assert.equal(row.progress, 'signature_review')
  assert.equal(progressLabel(row.progress), 'Проверяем подпись')
  assert.equal(progressLabel(row.progress, true), 'Проверить подпись')

  db.exec("update campaign_contracts set signed_at=11 where id='current'")
  stage.run('promo-0','review')
  assert.deepEqual(partner(), [])
  assert.deepEqual(staff(), ['review'])
  db.exec(`insert into market_publications (submission_id,public_id,reviewed,paid,erid,version,updated_by,updated_at,until_day)
    values ('promo-0','offer',1,0,'',1,'staff',12,'')`)
  assert.deepEqual(partner(), [])
  db.exec("update market_publications set erid='erid'")
  assert.deepEqual(partner(), [])
  assert.deepEqual(staff(), ['preparing'])
  assert.equal(list(email, 'preparing').total,1)
  assert.equal(list(email, 'review').total,0)
  db.exec('update market_publications set paid=1')
  assert.deepEqual(partner(), [])
  assert.deepEqual(staff(), ['preparing'])
  stage.run('promo-0','published')
  assert.deepEqual(staff(), [])
  assert.deepEqual(partner(), [])
  assert.equal(list(email, 'published').items[0].progress, 'published')
  db.exec('update market_publications set paid=0')
  stage.run('promo-0','stopped')
  assert.equal(list(email,'stopped').items[0].progress,'stopped')
  assert.deepEqual(partner(),[])
})
