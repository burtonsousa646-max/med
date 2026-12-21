// Проверка собранного кабинета на локальном сервере. Письма остаются в памяти.
import { test } from 'node:test'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { chromium } from 'playwright'

test('TC4–TC13. Сотрудники, фильтры и сортировка кампаний и предложений, обзор филиала, воронка продаж, реферальный вход, просмотр кампании и оплата после публикации', {timeout:80_000}, async t=>{
  process.env.DB_PATH=':memory:'
  const {createMvp}=await import('../server/mvp.ts')
  const {createV4Staff}=await import('../server/v4-staff.ts')
  const {db}=await import('../server/db.ts')
  const admin='sales-admin@example.test', manager='seller@beeline.ru', lead='supervisor@beeline.ru'
  const buyer='buyer@example.test', second='second@beeline.ru'
  const inbox=new Map()
  const send=async (email,code)=>{inbox.set(email,code)}
  const app=new Hono()
  app.route('/api/mvp',createMvp(send,email=>email===admin?'admin':undefined))
  app.route('/api/v4/staff',createV4Staff({addresses:[],administrators:[admin]},send))
  app.all('/api/*',c=>c.notFound())
  app.use('*',serveStatic({root:'dist'}))
  app.get('*',serveStatic({root:'dist',path:'index.html'}))
  const server=serve({fetch:app.fetch,hostname:'127.0.0.1',port:0})
  t.after(()=>{server.closeAllConnections();server.close();db.close()})
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
  t.after(()=>browser.close())
  const errors=[]
  async function login(email,url=origin+'/app/sales') {
    const page=await browser.newPage({viewport:{width:1366,height:900},reducedMotion:'reduce'})
    page.setDefaultTimeout(7500)
    if (email!==admin && email!==buyer) page.on('request',request=>{
      if (request.url().includes('/api/v4/staff')) errors.push('Запрос модерации из продаж')
    })
    page.on('pageerror',error=>errors.push(error.message))
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin ? route.continue() : route.abort())
    if (email===buyer) {
      const visit=page.waitForResponse(r=>r.url()===origin+'/api/mvp/referral')
      await page.goto(url)
      assert.equal((await visit).status(),204)
      assert.equal(new URL(page.url()).searchParams.has('ref'),false)
      await page.getByRole('link',{name:'Войти в кабинет',exact:true}).click()
    } else await page.goto(url)
    await page.locator('input[type=email]').fill(email)
    await page.locator('form button').first().click()
    await page.locator('.mvp-code').waitFor()
    await page.locator('.mvp-code').fill(inbox.get(email))
    await page.getByRole('button',{name:'подтвердить',exact:true}).click()
    await page.waitForURL(email===buyer?'**/app/campaigns/new':'**/app/sales')
    return page
  }
  async function choose(page,label,value) {
    await page.getByRole('combobox',{name:label,exact:true}).click()
    await page.getByRole('option',{name:value,exact:true}).click()
  }
  async function edit(page,label,value) {
    await choose(page,label,value)
    await Promise.all([
      page.waitForResponse(r=>r.url().endsWith(label.startsWith('Менеджер · ')?'/api/mvp/sales':'/api/mvp/sales/team') && r.status()===200),
      page.getByRole('button',{name:'Сохранить · '+label,exact:true}).click(),
    ])
    await page.getByRole('button',{name:'Сохранить · '+label,exact:true}).waitFor({state:'hidden'})
  }
  async function checkCampaign(page) {
    assert.equal(await page.getByRole('link',{name:/без оплаты/i}).count(),0)
    const open=page.getByRole('button',{name:'Скидка на завтрак',exact:true})
    const dialog=page.getByRole('dialog',{name:'Кампания',exact:true})
    await open.click()
    await dialog.getByText('SALES20',{exact:true}).waitFor()
    const content=await dialog.innerText()
    for (const text of [company,inn,manager,'Москва','Подписан','Пройдена','Ждём оплату','EridExample',
      '01.07.2099','9 %','2500 ₽','постбэк','весь город','Москва, ул. Первая, 12']) assert.ok(content.includes(text),text)
    assert.equal(await dialog.getByRole('button',{name:/Опубликовать|Подтвердить оплату|Изменить/}).count(),0)
    assert.ok(await dialog.locator('.sales-detail').evaluate(d=>d.scrollWidth<=d.clientWidth))
    await page.keyboard.press('Escape')
    await dialog.waitFor({state:'hidden'})
    assert.ok(await open.evaluate(button=>document.activeElement===button))
  }
  const seller=await login(manager)
  await seller.goto(origin+'/app/sales?view=unpaid')
  const displayed=await seller.getByLabel('Моя ссылка для клиентов').inputValue()
  // Перехватываем копирование в тесте, чтобы не менять буфер обмена пользователя.
  let link=''
  await seller.exposeFunction('copyClientLink',text=>{link=text})
  await seller.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:window.copyClientLink}}))
  await seller.getByRole('button',{name:'Скопировать',exact:true}).click()
  await seller.getByText('Ссылка скопирована',{exact:true}).waitFor()
  assert.equal(link,displayed)
  const code=new URL(link).searchParams.get('ref')
  assert.match(code,/^[\w-]{24}$/)
  assert.equal(link,origin+'/?ref='+code)
  await seller.goto(origin+'/app/sales')
  const other=await login(second)
  const supervisor=await login(lead)
  const boss=await login(admin)
  const employees=page=>page.getByRole('link',{name:'сотрудники',exact:true})
  const roleField=address=>'Роль · '+address
  const teamPath=origin+'/app/staff/team'
  await seller.goto(teamPath)
  await seller.getByRole('heading',{name:'Мои продажи'}).waitFor()
  assert.equal(await employees(seller).count(),0)
  assert.equal(await seller.getByRole('table').count(),0)
  await boss.getByRole('heading',{name:'Продажи',exact:true}).waitFor()
  assert.equal(await boss.getByRole('button',{name:/Команда/}).count(),0)
  await employees(boss).click()
  await boss.waitForURL(teamPath)
  await boss.getByRole('cell',{name:admin,exact:true}).waitFor()
  assert.equal(await boss.getByRole('table').count(),1)
  await edit(boss,roleField(lead),'Руководитель')
  const moderator='moderator@example.test'
  await boss.getByRole('button',{name:'Добавить модератора'}).click()
  const add=boss.getByRole('dialog',{name:'Добавить модератора'})
  await add.getByLabel('Рабочая почта').fill(moderator)
  await add.getByRole('button',{name:'Добавить',exact:true}).click()
  await boss.getByRole('row').filter({hasText:moderator}).getByText('Модератор',{exact:true}).waitFor()
  assert.equal(await boss.getByLabel(roleField(moderator)).count(),0)
  await boss.goto(origin+'/app/sales?view=team')
  await boss.waitForURL(teamPath)
  await boss.getByRole('combobox',{name:roleField(lead)}).getByText('Руководитель').waitFor()
  const search=boss.getByRole('searchbox',{name:'Поиск по почте'})
  await search.fill(lead)
  assert.equal(await boss.getByRole('row').count(),2)
  await search.clear()
  await supervisor.reload()
  const partner=await login(buyer,link)
  const inn='7707083893',company='Кофейня на Садовой'
  const post=(path,data)=>partner.request.post(origin+'/api/mvp/'+path,{data})
  assert.equal((await post('company',{inn,company,addr:''})).status(),200)
  const key=randomUUID()
  db.prepare('insert into campaign_contracts(id,email,inn,company,created_at,signed_at) values(?,?,?,?,?,?)')
    .run(key,buyer,inn,company,Date.now(),Date.now())
  const sent=await post('campaigns',{inn,key,promo:{
    code:'SALES20',off:'20',cond:'Скидка на завтрак',site:'shop.example.test',till:'2099-07-01',
    fee:'9',check:'2500',via:'постбэк',design:'coffee-teal.png',addresses:['Москва, ул. Первая, 12'],
    online:false,mode:'manual',area:'весь город',city:'Москва',
  }})
  assert.equal(sent.status(),201,await sent.text())
  const {id}=await sent.json()
  await boss.goto(origin+'/app/staff/'+id)
  await boss.getByLabel(/Предложение проверено/).check()
  await boss.getByLabel(/Идентификатор рекламы/).fill('EridExample')
  await boss.getByRole('button',{name:'Опубликовать на витрине',exact:true}).click()
  await boss.getByRole('button',{name:'Подтвердить оплату',exact:true}).waitFor()
  await boss.getByRole('link',{name:'кампании',exact:true}).click()
  const active=boss.getByRole('region',{name:'Активна',exact:true})
  await active.getByText(company,{exact:true}).waitFor()
  await seller.reload()
  await seller.getByRole('button',{name:company,exact:true}).waitFor()
  const counts=page=>page.locator('.ca-stage strong').allTextContents()
  assert.deepEqual(await counts(seller),['1','1','1','1','1','0'])
  await seller.getByRole('button',{name:company,exact:true}).click()
  await seller.getByRole('heading',{name:company,exact:true}).waitFor()
  await seller.getByText('Договор подписан').waitFor()
  assert.deepEqual(await counts(seller),['1','1','1','1','1','0'])
  await seller.locator('[data-step=sales]').click()
  await seller.getByRole('heading',{name:'Опубликованные кампании'}).waitFor()
  await seller.locator('#sales-list:focus').waitFor()
  await checkCampaign(seller)
  await seller.getByRole('heading',{name:'Опубликованные кампании'}).waitFor()
  await seller.getByRole('button',{name:'Включить тёмную тему'}).click()
  await seller.locator('.crm-shell[data-theme=invert]').waitFor()
  await seller.getByRole('button',{name:/Ждём оплату/}).click()
  await seller.getByText('Ждём оплату',{exact:true}).waitFor()
  assert.deepEqual(await counts(seller),['1','1','1','1','1','0'])
  await seller.setViewportSize({width:360,height:800})
  await seller.getByRole('button',{name:'Открыть меню'}).click()
  await seller.getByRole('dialog').getByRole('button',{name:'Включить светлую тему'}).waitFor()
  assert.equal(await seller.getByRole('button',{name:'Настройки интерфейса'}).count(),0)
  await seller.keyboard.press('Escape')
  assert.equal(await seller.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  await seller.getByRole('searchbox',{name:'Поиск'}).fill('завтрак')
  await seller.getByRole('button',{name:'Найти',exact:true}).click()
  await checkCampaign(seller)
  assert.equal(await seller.getByRole('searchbox',{name:'Поиск'}).inputValue(),'завтрак')
  await seller.getByRole('heading',{name:'Неоплаченные кампании'}).waitFor()
  await other.reload()
  await other.getByText(/Когда клиент зарегистрируется/).waitFor()
  await supervisor.reload()
  await supervisor.getByRole('button',{name:company,exact:true}).waitFor()
  assert.deepEqual(await counts(supervisor),['1','1','1','1','1','0'])
  await boss.goto(origin+'/app/staff?view=tasks&task=payment')
  await boss.getByText(company,{exact:true}).first().click()
  await boss.getByRole('button',{name:'Подтвердить оплату',exact:true}).click()
  await boss.getByRole('button',{name:'Снять отметку об оплате'}).waitFor()
  await seller.reload()
  await seller.locator('.crm-shell[data-theme=invert]').waitFor()
  await seller.getByRole('button',{name:/Без оплаты 0/}).click()
  await seller.locator('[data-step=paid]').getByText('1',{exact:true}).waitFor()
  await seller.getByText('Все опубликованные кампании оплачены.').waitFor()
  await edit(supervisor,'Менеджер · '+inn,second)
  await seller.goto(origin+'/app/sales')
  await seller.getByText(/Когда клиент зарегистрируется/).waitFor()
  await other.reload()
  await other.getByText(company,{exact:true}).waitFor()
  assert.deepEqual(errors,[])
})
