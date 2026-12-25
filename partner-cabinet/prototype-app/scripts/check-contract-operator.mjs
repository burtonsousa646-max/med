import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { demoContractOperator } from '../shared/campaign-contract.ts'
import { assertContractOperator, contractPageText } from './contract-fixture.mjs'

export async function checkContractOperator({boss,supervisor,seller,partner,origin,inn,company}) {
  const pageUrl=origin+'/app/staff/contract-operator', endpoint=origin+'/api/v4/staff/contract-operator'
  const output=process.env.CONTRACT_TEST_OUTPUT
  const details={legalName:company,kpp:'770101001',ogrn:'1027700132195',legalAddress:'г. Москва',
    signer:'Тестов Иван',signerRole:'Директор',bank:'Банк партнёра',bik:'044525225',
    account:'40702810000000000001',correspondentAccount:'30101810000000000001',taxSystem:'УСН'}
  async function prepare() {
    const url=origin+'/api/mvp/contracts/'+randomUUID()
    const response=await partner.request.post(url,{data:{inn,details,version:0,operator:demoContractOperator}})
    assert.equal(response.status(),200)
    assert.ok(!(await response.text()).includes(demoContractOperator.signer))
    return async()=> (await partner.request.get(url+'/pdf')).body()
  }
  const first=await prepare(), blank=await first()
  const text=(await contractPageText(blank)).join(' ')
  assert.match(text,/Исполнитель — ПАО «ВымпелКом» .*Должность _+ ФИО _+/u)
  assert.match(text,/Банк _+ БИК _+ Расчётный счёт _+ Корреспондентский счёт _+/u)
  assert.ok(!text.includes(demoContractOperator.signer))
  if (output) await writeFile(output+'/blank.pdf',blank)

  for (const page of [supervisor,seller,partner]) {
    const requests=[]
    page.on('request',req=>{if(req.url()===endpoint)requests.push(req.url())})
    await page.goto(pageUrl)
    await page.waitForURL(origin+(page===partner?'/app/campaigns':'/app/sales'))
    await page.locator('.crm-shell').waitFor()
    assert.equal(await page.getByRole('link',{name:'реквизиты договора'}).count(),0)
    assert.deepEqual(requests,[])
    for (const response of [await page.request.get(endpoint),await page.request.post(endpoint,{data:{version:0,operator:demoContractOperator}})]) {
      assert.ok([401,403].includes(response.status()))
    }
  }

  const shot=async(name)=>{
    assert.ok(await boss.locator('html').evaluate(async html=>{
      await html.ownerDocument.fonts.ready
      return html.scrollWidth<=html.clientWidth
    }))
    if (output) await boss.screenshot({path:output+'/'+name+'.png',animations:'disabled'})
  }
  const nav=async(name)=>{
    if (boss.viewportSize().width<600) await boss.getByRole('button',{name:'Открыть меню'}).click()
    await boss.getByRole('link',{name,exact:true}).click()
  }
  const empty=boss.getByRole('heading',{name:'Реквизиты не загружены'})
  const preview=boss.getByRole('dialog',{name:'Проверьте реквизиты'})
  const choose=async(body,name='test.json')=>{
    const picker=boss.waitForEvent('filechooser')
    await boss.getByRole('button',{name:/Выбрать файл|Заменить файл/}).click()
    await (await picker).setFiles({name,mimeType:'application/json',buffer:Buffer.from(typeof body==='string'?body:JSON.stringify(body))})
  }
  const posts=[]
  boss.on('request',req=>{if(req.url()===endpoint && req.method()==='POST')posts.push(req.method())})
  for (const theme of ['light','dark']) {
    await boss.setViewportSize({width:1366,height:900})
    if (theme==='dark') await boss.getByRole('button',{name:'Включить тёмную тему'}).click()
    for (const [size,width,height] of [['desktop',1366,900],['phone',375,812]]) {
      await boss.setViewportSize({width,height})
      await nav('сотрудники')
      await boss.locator('.crm-table tbody tr').first().waitFor()
      await shot('team-'+size+'-'+theme)
      await nav('реквизиты договора')
      await empty.waitFor()
      assert.equal(await boss.locator('.crm-shell').getAttribute('data-theme'),theme==='dark'?'invert':null)
      await shot('operator-'+size+'-'+theme)
      await choose(demoContractOperator)
      await preview.getByText(demoContractOperator.signer,{exact:true}).waitFor()
      await shot('preview-'+size+'-'+theme)
      assert.ok(await preview.locator('dt,dd').evaluateAll(fields=>fields.every(field=>field.scrollWidth<=field.clientWidth)))
      if (size==='phone') assert.ok(await preview.locator('dd').last().evaluate(field=>field.getBoundingClientRect().top>=field.previousElementSibling.getBoundingClientRect().bottom))
      await preview.getByRole('button',{name:'Отмена'}).click()
      await preview.waitFor({state:'hidden'})
    }
  }
  assert.equal(posts.length,0)
  const download=boss.waitForEvent('download')
  await boss.getByRole('link',{name:'Скачать шаблон'}).click()
  const template=JSON.parse(await readFile(await (await download).path(),'utf8'))
  assert.deepEqual(template,Object.fromEntries(Object.keys(demoContractOperator).map(key=>[key,''])))
  for (const [body,name,reason] of [['{','bad.json','формат JSON'],[' '.repeat(8193),'big.json','8 КБ'],
    [demoContractOperator,'bad.docx','расширением'],[template,'empty.json','ФИО'],[{...demoContractOperator,bik:'0'},'short.json','9 цифр']]) {
    await choose(body,name)
    await boss.getByRole('alert').filter({hasText:reason}).waitFor()
    assert.equal(posts.length,0)
  }
  const apply=async(operator,version)=>{
    await choose(operator)
    await preview.getByRole('button',{name:'Применить реквизиты'}).click()
    await boss.getByText('Реквизиты сохранены.',{exact:false}).waitFor()
    await boss.reload()
    await boss.getByText('Версия '+version+' ·',{exact:false}).waitFor()
    assert.ok(!(await boss.locator('body').innerText()).includes(operator.signer))
  }
  await apply(demoContractOperator,1)
  await shot('saved-phone-dark')
  const second=await prepare(), issued=await second()
  assertContractOperator(await contractPageText(issued))
  await boss.setViewportSize({width:1366,height:900})
  const replacement={...demoContractOperator,signer:'Сменов Пётр Иванович',signerRole:'Представитель по договорам',
    bank:'Второй тестовый банк',bik:'012345678',account:'0'.repeat(19)+'3',correspondentAccount:'0'.repeat(19)+'4'}
  const stale=await boss.context().newPage()
  stale.setDefaultTimeout(7500)
  await stale.goto(pageUrl)
  await stale.getByText('Версия 1 ·',{exact:false}).waitFor()
  await stale.locator('input[type=file]').setInputFiles({name:'old.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(demoContractOperator))})
  const staleApply=stale.getByRole('button',{name:'Применить реквизиты'})
  await staleApply.waitFor()
  await apply(replacement,2)
  assert.equal(posts.length,2)
  await staleApply.click()
  await stale.getByRole('alert').filter({hasText:'Реквизиты уже изменились'}).waitFor()
  await stale.getByText('Версия 2 ·',{exact:false}).waitFor()
  await stale.close()
  const updated=await (await prepare())()
  assertContractOperator(await contractPageText(updated),replacement)
  assert.deepEqual(await first(),blank)
  assert.deepEqual(await second(),issued)
  if (output) await writeFile(output+'/updated.pdf',updated)
}
