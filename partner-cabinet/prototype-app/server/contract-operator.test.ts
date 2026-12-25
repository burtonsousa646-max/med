import { after, test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import type { components } from '../src/api.gen.ts'
import { demoContractOperator } from '../shared/campaign-contract.ts'
import { responseJson } from './test-response.ts'

const testDir = mkdtempSync(join(tmpdir(), 'contract-settings-'))
process.env.DB_PATH = join(testDir, 'settings.sqlite')
process.env.CONTRACT_OPERATOR_FILE = join(testDir, 'operator.json')
writeFileSync(process.env.CONTRACT_OPERATOR_FILE, JSON.stringify(demoContractOperator))
const { createMvp } = await import('./mvp.ts')
const { createV4Staff } = await import('./v4-staff.ts')
const { db } = await import('./db.ts')
after(() => { db.close(); rmSync(testDir, { recursive: true, force: true }) })

const admin = 'operator-admin@example.test'
const inbox = new Map<string,string>()
function captureCode(email:string, code:string) {
  inbox.set(email, code)
  return Promise.resolve()
}
const api = createMvp(captureCode)
const staff = createV4Staff({addresses:['employee@example.test'],administrators:[admin]},captureCode)
const post = (body: object, cookie = '') => ({ method:'POST', headers:{ 'Content-Type':'application/json', Cookie:cookie }, body:JSON.stringify(body) })
async function login(email: string) {
  const challenge = await responseJson<{challenge:string}>(await api.request('/code', post({email})))
  const verified = await api.request('/verify',post({email,...challenge,code:inbox.get(email)}))
  assert.equal(verified.status,200)
  return verified.headers.get('Set-Cookie')!.split(';')[0]
}

void test('TC20 / R7.6. Настройки договора доступны только администратору',async()=>{
  const path='/contract-operator'
  for (const [cookie,expected] of [['',401],[await login('operator-partner@example.test'),401],[await login('employee@example.test'),403]] as const) {
    assert.equal((await staff.request(path,{headers:{cookie}})).status,expected)
    assert.equal((await staff.request(path,post({operator:demoContractOperator,version:0},cookie))).status,expected)
  }
})

void test('TC20 / R7.6. Загрузка атомарна, переживает перезапуск и не меняет готовый PDF',async()=>{
  const cookie=await login(admin)
  const profile={inn:'7707083893',company:'Партнёр',addr:'г. Самара'}
  const contractDetails={...demoContractOperator,legalName:'ООО Партнёр',kpp:'770101001',ogrn:'1027700132195',legalAddress:'г. Самара',taxSystem:'УСН'}
  const settings='/contract-operator'
  const read=()=>staff.request(settings,{headers:{cookie}})
  const save=(operator:unknown,version=0)=>staff.request(settings,post({operator,version},cookie))
  const owner=await login('operator-pdf@example.test'), path='/contracts/'+randomUUID()
  await api.request('/company',post(profile,owner))
  const prepare=(version:number)=>api.request(path,post({inn:profile.inn,details:contractDetails,version},owner))
  const download=async()=>new Uint8Array(await (await api.request(path+'/pdf',{headers:{cookie:owner}})).arrayBuffer())
  const status=await read()
  assert.equal(status.headers.get('Cache-Control'),'private, no-store')
  assert.deepEqual(await status.json(),{source:'file',version:0,updatedAt:null})
  assert.equal((await prepare(0)).status,200)
  const original=await download()
  const operator={...demoContractOperator,signer:'Заменов Иван Иванович',bik:'012345678'}
  const result=await save(operator)
  assert.equal(result.status,200)
  const updated=await responseJson<components['schemas']['ContractOperatorStatus']>(result)
  assert.deepEqual(updated,{source:'upload',version:1,updatedAt:updated.updatedAt})
  assert.equal(typeof updated.updatedAt,'number')
  assert.deepEqual(await (await read()).json(),updated)
  assert.deepEqual(await download(),original)

  for (const patch of [{signer:''},{signerRole:'  '},{bank:'а\nб'},{bank:'Б'.repeat(151)},{bik:123456789},
    {bik:'123'},{account:'1'.repeat(19)},{correspondentAccount:'0'.repeat(21)},{extra:'лишнее'}]) {
    const response=await save({...operator,...patch},1)
    assert.equal(response.status,422)
    assert.ok(!(await response.text()).includes(operator.signer))
  }
  assert.equal((await save({...operator,signer:'Ф'.repeat(9000)},1)).status,413)
  assert.equal((await staff.request(settings,{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:'{'})).status,422)
  assert.equal((await staff.request(settings,{method:'POST',headers:{cookie,'Content-Type':'text/plain'},body:JSON.stringify({operator,version:1})})).status,422)
  assert.equal((await save(demoContractOperator,0)).status,409)
  assert.deepEqual(await (await read()).json(),updated)
  const restarted=execFileSync(process.execPath,['--disable-warning=ExperimentalWarning','--input-type=module','-e',
    "import {readContractOperator} from './server/contract-operator.ts'; console.log(JSON.stringify(await readContractOperator()))"],{encoding:'utf8'})
  assert.deepEqual(JSON.parse(restarted),{operator,status:updated})
  const events=db.prepare('select * from contract_operator_events').all()
  assert.deepEqual(events.map(row=>({...row})),[{version:1,employee:admin,updated_at:updated.updatedAt}])

  db.prepare('update contract_operator set details=?').run('{')
  assert.equal((await prepare(1)).status,503)
  assert.deepEqual(await download(),original)
  assert.equal((await save(demoContractOperator,1)).status,200)
  assert.equal((await prepare(1)).status,200)
})
