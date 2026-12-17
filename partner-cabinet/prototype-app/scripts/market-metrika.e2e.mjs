// Проверка после pnpm build. Все запросы перехватываются до выхода в сеть.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { goals as registeredGoals } from '../src/analytics.ts'
import { chromium } from 'playwright'
import { funnelCounterId } from '../shared/funnel-counter.ts'

const origin = 'https://showcase.example.test'
const counter = funnelCounterId({ MODE: 'production' })
const tag = 'https://mc.yandex.ru/metrika/tag.js?id=' + counter
const pixel = 'https://mc.yandex.ru/watch/' + counter
const offers = Array.from({length: 6}, (_, i) => ({
  id: 'private-id-' + i, name: 'Кофейня ' + i, group: 'food', category: 'Кофе',
  online: false, addresses: ['Москва, ул. Тестовая, 1'], website: 'https://partner.example.test/?private-link',
  erid: 'private-erid', image: '/logos/benefits/beeline.svg', logo: '',
  offer: { title: 'На кофе', discount: '20', promo: 'private-code', until: '2030-01-01' },
}))
const first = offers[0]
const goalNames = new Set()

test('Метрика лендинга, витрины и пути партнёра в собранном приложении', async t => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
  t.after(() => browser.close())
  const errors = []
  async function visit(path, { mobile = false, motion = false, js = true, block = false, host = origin } = {}) {
    const context = await browser.newContext({ viewport: mobile ? {width:390,height:844} : {width:1366,height:900},
      reducedMotion: motion ? 'no-preference' : 'reduce', javaScriptEnabled: js })
    t.after(() => context.close())
    const page = await context.newPage()
    page.setDefaultTimeout(6000)
    page.on('pageerror', error => errors.push(error.message))
    await page.clock.setFixedTime(new Date('2026-12-04T12:00:00+03:00'))
    const external = []
    await page.context().route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.origin !== host) {
        external.push(url.href)
        if (!block && url.href === tag) return route.fulfill({ contentType: 'application/javascript', body:
          'window.calls = (window.ym.a || []).map(args => Array.from(args)); window.ym = (...args) => window.calls.push(args)' })
        return route.abort()
      }
      const resource = url.pathname
      if (resource === '/api/market/offers') {
        const offset = Number(url.searchParams.get('offset'))
        return route.fulfill({ json: { items: offset ? offers.slice(4) : offers.slice(0,4), more: !offset, categories: { food: 6 } } })
      }
      if (resource === '/api/market/nearby') return route.fulfill({ json: {items:[
        { offerId:first.id, group:first.group, address:first.addresses[0], title:first.offer.title, brand:first.name, benefit:'Скидка' },
      ]} })
      if (resource === '/api/market/search') return route.fulfill({ json: { items: offers, more:false, reply:'Готово' } })
      if (resource === '/api/market/offers/beeline') return route.fulfill({ json: {
        ...first, website: '', offer: {...first.offer,promo:''},
        source:{url:'https://beeline.example.test/',name:'билайн',fetchedAt:'2026-12-01',sections:[]},
      }})
      if (resource === '/api/market/offers/missing') return route.fulfill({ status:404, json:{} })
      if (resource.startsWith('/api/market/offers/')) return route.fulfill({ json: route.request().method()==='POST'
        ? { selectionCount: 1 } : offers.find(item => resource.endsWith('/'+item.id)) ?? first })
      if (resource === '/api/mvp/session') return route.fulfill({ contentType:'application/json', body:'null' })
      if (resource.startsWith('/api/')) return route.fulfill({ json:{} })
      if (route.request().isNavigationRequest()) return route.fulfill({ path: /^\/(v6\/?|market(\/.*)?)?$/.test(resource) ? 'dist/public-counter.html' : 'dist/index.html' })
      if (/^\/(assets|logos|img)\/[\w./-]+$/.test(resource)) return route.fulfill({ path: 'dist' + resource })
      return route.abort()
    })
    await page.goto(host + path, { referer: 'https://source.example.test/private-referrer?private-query' })
    const calls = () => page.evaluate(() => window.calls ?? [])
    const goals = async () => {
      const sent = (await calls()).filter(c => c[1] === 'reachGoal')
      for (const c of sent) goalNames.add(c[2])
      return sent.map(c => c[2])
    }
    const button = name => page.getByRole('button', {name, exact:true})
    return { page, external, calls, goals, button }
  }

  await t.test('Разделы, меню, площадки, FAQ и спецпроект не создают кампанию', async () => {
    const { page, calls, goals, button } = await visit('/v6/?utm_source=test&private=private-query',{mobile:true})
    await button('Открыть меню').click()
    await page.locator('#cv6-navigation a[href="#audience"]').click()
    await page.waitForFunction(()=>window.calls?.some(c=>c[3]?.section==='audience'))
    await button('На сайте').click()
    await button('На сайте').press('ArrowRight')
    const question = page.locator('#carnica-faq-price summary')
    await question.click()
    await page.waitForFunction(()=>window.calls.some(c=>c[2]==='mvp_faq_open'))
    await question.press('Enter')
    await page.route('**/api/v6/special-project-requests',route=>route.fulfill({status:201,json:{id:'private-response',status:'accepted'}}))
    await page.route('**/api/v6/special-project-requests',route=>route.fulfill({status:503,json:{}}),{times:1})
    await button('Обсудить спецпроект').click()
    const dialog = page.locator('dialog.ym-hide-content')
    await dialog.locator('[name=company].ym-disable-keys').fill('private-company')
    await dialog.locator('[name=email].ym-disable-keys').fill('private-email@example.test')
    await dialog.locator('[name=brief].ym-disable-keys').fill('private-brief')
    await dialog.getByRole('checkbox').check()
    await button('Отправить заявку').click()
    await dialog.getByRole('alert').waitFor()
    await button('Отправить заявку').click()
    await dialog.getByText('Заявка принята').waitFor()
    await button('Готово').click()
    for (const selector of ['.cv6-hero','#audience','#audience-how','#showcase','#pricing','#faq','#start','footer']) {
      await page.locator(selector).evaluate(node=>node.scrollIntoView({behavior:'instant',block:'center'}))
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
    }
    await page.waitForFunction(()=>window.calls.filter(c=>c[2]==='mvp_section_view').length===8)
    const sent = await calls()
    assert.deepEqual(sent.filter(c=>c[1]==='hit').map(c=>c[2]),[origin+'/v6?utm_source=test'])
    assert.equal(new Set(sent.filter(c=>c[2]==='mvp_section_view').map(c=>c[3].section)).size,8)
    assert.deepEqual(sent.filter(c=>c[2]==='mvp_placement_select').map(c=>c[3].placement),['web','partners'])
    assert.deepEqual((await goals()).filter(goal=>goal!=='mvp_section_view'),[
      'mvp_landing_view','mvp_menu_open','mvp_navigation_click','mvp_placement_select','mvp_placement_select','mvp_faq_open',
      'mvp_special_open','mvp_special_attempt','mvp_special_error','mvp_special_attempt','mvp_special_submitted',
    ])
    assert.ok(!JSON.stringify(sent).includes('private-'))
    await page.getByRole('link',{name:'Обработка данных',exact:true}).click()
    await page.waitForFunction(()=>window.calls.at(-1)[1]==='destruct')
    assert.equal((await goals()).at(-1),'mvp_document_click')
    assert.equal((await calls()).at(-1)[1],'destruct')
  })

  await t.test('Каждая кнопка запуска и обычный вход различаются, Вебвизор выключается до формы', async () => {
    const { page, calls, external, button } = await visit('/v6',{motion:true})
    await button('Приостановить видео').click()
    await button('Воспроизвести видео').click()
    for (const source of ['hero','how','where','promo','final','login']) {
      await page.locator(source==='login'?'.cv6-login':'[data-campaign-start='+source+']').click()
      await page.getByLabel('рабочая почта').waitFor()
      await page.waitForFunction(()=>window.calls.at(-1)[2]==='mvp_login_view')
      const last = (await calls()).slice(-5)
      assert.equal(last[0][2],source==='login'?'mvp_login_click':'mvp_start_click')
      assert.equal(last[0][3].source,source==='login'?'header':source)
      assert.deepEqual(last.slice(1).map(c=>c[1]),['destruct','init','hit','reachGoal'])
      for (const key of ['webvisor','clickmap','trackLinks']) assert.equal(last[2][2][key],false)
      assert.equal(last[3][2],origin+'/app/')
      await page.goBack()
      await page.locator('.cv6-login').waitFor()
    }
    const sent = await calls()
    assert.equal(external.filter(url=>url===tag).length,1)
    assert.deepEqual(sent.filter(c=>c[2]==='mvp_video_toggle').map(c=>c[3].action),['pause','play'])
    assert.equal(sent.filter(c=>c[2]==='mvp_start_click').length,5)
    assert.equal(sent.filter(c=>c[2]==='mvp_login_click').length,1)
    assert.ok(sent.every(c=>c[0]===counter))
  })

  await t.test('Партнёр с договором проходит от лендинга до одной подтверждённой отправки', async () => {
    const { page, calls, goals, button } = await visit('/?utm_source=fixture&token=private-token')
    const email = 'private-mail@example.test'
    const profile = { company:'private-company', inn:'7707083893', addr:'' }
    let verified = false, promo, attempts = 0
    await page.route('**/api/mvp/**',route=>{
      const req = route.request()
      const path = new URL(req.url()).pathname.slice('/api/mvp'.length)
      const reply = (data,status=200) => route.fulfill({ contentType:'application/json', status, body:JSON.stringify(data) })
      if (path==='/session') return reply(verified ? { email, profile } : null)
      if (path==='/code') return reply({challenge:'private-challenge'})
      if (path==='/verify') {
        verified = req.postDataJSON().code === '654321'
        return verified ? reply({}) : reply({ message:'Ошибка входа' },422)
      }
      if (path==='/companies') return reply([profile])
      if (path==='/dashboard') return reply({recent:[]})
      if (path==='/notifications') return reply({items:[],unread:0})
      if (path==='/contracts/reusable') return reply({...profile,id:'private-contract',signedAt:Date.now(),version:1})
      if (path.startsWith('/drafts/')) return reply(req.method()==='GET'?null:{version:req.postDataJSON().version+1})
      if (path==='/campaigns' && req.method()==='POST') {
        promo = req.postDataJSON().promo
        if (!attempts++) return reply({message:'Нет подтверждения'},503)
        return reply({id:'private-receipt',created:false})
      }
      if (path==='/campaigns/private-receipt') return reply({status:'review',profile,promo,submittedAt:Date.now()})
      return reply(null)
    })
    await page.locator('[data-campaign-start=hero]').click()
    await page.getByLabel('рабочая почта').fill(email)
    await button('получить код').click()
    await page.getByLabel('код из письма').fill('123456')
    await button('подтвердить').click()
    await page.getByText('Ошибка входа').waitFor()
    await page.getByLabel('код из письма').fill('654321')
    await button('подтвердить').click()
    await button('Отправить кампанию').click()
    await page.getByLabel('Заголовок предложения').fill('Скидка на завтрак')
    await page.getByLabel('промокод',{exact:true}).fill('TEST2026')
    await page.getByLabel('скидка, %').fill('10')
    await page.getByRole('radio',{name:'Только онлайн',exact:true}).check()
    await page.getByLabel('Ссылка для заказа').fill('https://order.example.test/private-cart')
    await button('Отправить кампанию').click()
    await page.getByText('Нет подтверждения').waitFor()
    assert.ok(!(await goals()).includes('mvp_campaign_submitted'))
    await button('Отправить кампанию').click()
    await page.locator('.mvp-done h1').filter({hasText:'Скидка на завтрак'}).waitFor()
    assert.equal(promo.site,'https://order.example.test/private-cart')
    await page.waitForFunction(()=>window.calls.some(c=>c[2]==='mvp_receipt_view'))
    const sent = await calls()
    assert.deepEqual((await goals()).filter(name=>name!=='mvp_section_view'),[
      'mvp_landing_view','mvp_start_click','mvp_login_view','mvp_code_sent','mvp_login_error','mvp_email_verified',
      'mvp_promo_view','mvp_validation_error','mvp_submit_attempt','mvp_submit_error','mvp_submit_attempt',
      'mvp_campaign_submitted','mvp_receipt_view',
    ])
    assert.equal(sent.find(c=>c[2]==='mvp_campaign_submitted')[3].reused,true)
    assert.ok(sent.every(c=>c[0]===counter))
    assert.deepEqual(sent.filter(c=>c[1]==='hit').map(c=>c[2]),[
      origin+'/?utm_source=fixture',origin+'/app/',origin+'/app/campaigns/new',origin+'/app/campaigns/detail',
    ])
    for (const value of ['private-',profile.inn,'654321','TEST2026','draft=']) assert.ok(!JSON.stringify(sent).includes(value))
  })

  await t.test('Просмотры из обоих кабинетов исключены даже после перезагрузки', async () => {
    for (const hash of ['#partner-preview','#staff-preview']) {
      const { page, external, button, calls } = await visit('/market/offer/private-id-0'+hash)
      await page.getByRole('link',{name:'В кабинет',exact:true}).waitFor()
      if (hash==='#partner-preview') await page.waitForURL(url=>!url.hash)
      await page.reload()
      await page.getByRole('link',{name:'В кабинет',exact:true}).waitFor()
      await button('Добавить в избранное').click()
      await button('Условия предложения').click()
      await button('Закрыть условия').click()
      await button('Показать промокод').click()
      await page.evaluate(() => Object.defineProperty(navigator,'clipboard',{value:{ writeText:async()=>{} }}))
      await button('Скопировать промокод').click()
      await page.getByText('Промокод скопирован').waitFor()
      assert.deepEqual(await calls(),[])
      assert.ok(!external.some(url=>url.includes('mc.yandex.ru')))
      // Скопированная ссылка открывается в новой вкладке без состояния предпросмотра.
      const client = await page.context().newPage()
      client.setDefaultTimeout(6000)
      await client.goto(origin + new URL(page.url()).pathname)
      await client.waitForFunction(()=>window.calls?.some(c=>c[2]==='market_offer_open'))
      const events = await client.evaluate(()=>window.calls.filter(c=>c[1]==='reachGoal').map(c=>c[2]))
      assert.deepEqual(events,['market_view','market_offer_open'])
      await client.close()
    }
  })

  await t.test('Мобильная витрина, каталог, поиск, избранное и промокод', async () => {
    const { page, external, calls, goals, button } = await visit('/market?utm_source=fixture&phone=private-phone', { mobile:true })
    await button('кофе').click()
    await button('готово').click()
    await page.waitForFunction(() => window.calls?.length)
    const [init,hit] = await calls()
    assert.deepEqual(external.filter(url => url.includes('mc.yandex.ru')), [tag])
    assert.deepEqual(init.slice(0,2), [counter, 'init'])
    for (const option of ['defer','ssr','webvisor','accurateTrackBounce','trackLinks']) assert.equal(init[2][option],true,option)
    assert.equal(await page.evaluate(()=>window.calls[0][2].clickmap.filter()),false)
    assert.equal(init[2].ecommerce, 'dataLayer')
    assert.equal(init[2].referrer,'https://source.example.test/')
    assert.equal(init[2].url,origin+'/market/?utm_source=fixture')
    assert.equal(hit[2],init[2].url)
    await button('Показать ещё').click()
    const categories = page.getByRole('group',{name:'Категории',exact:true})
    await categories.getByRole('button').nth(1).click()
    await categories.getByRole('button').nth(1).click()
    await page.locator('.market-catalog a').first().click()
    await button('Добавить в избранное').click()
    await button('Условия предложения').click()
    await button('Закрыть условия').click()
    await button('Показать промокод').click()
    assert.equal(await page.locator('.market-page__code.ym-hide-content').count(),1)
    await page.evaluate(() => Object.defineProperty(navigator,'clipboard',{value:{ writeText:async()=>{throw new Error()} }, configurable:true}))
    await button('Скопировать промокод').click()
    await page.getByText('Выделите промокод и скопируйте вручную').waitFor()
    assert.ok(!(await goals()).includes('market_code_copy'))
    await page.evaluate(() => Object.defineProperty(navigator,'clipboard',{value:{ writeText:async()=>{} }}))
    await button('Скопировать промокод').click()
    await page.getByText('Промокод скопирован').waitFor()
    await page.getByRole('link',{name:'На сайт партнёра'}).click()
    await page.getByRole('link',{name:/Проложить маршрут/}).click()
    await page.getByRole('link',{name:'В каталог'}).click()
    await button('Открыть избранное').click()
    await page.getByRole('dialog',{name:'избранное'}).getByRole('link').click()
    await button('Убрать из избранного').click()
    await page.getByRole('link',{name:'В избранное'}).click()
    await button('Назад из избранного').click()
    await button('Открыть beeGPT').click()
    const input = page.getByRole('searchbox')
    await input.fill('private-search')
    await input.press('Enter')
    await page.getByRole('dialog',{name:'beeGPT'}).getByRole('button',{name:'Показать ещё'}).click()
    await page.getByRole('dialog',{name:'beeGPT'}).getByRole('link').first().click()
    await button('Показать промокод').waitFor()
    const sent = await calls()
    assert.ok(sent.every(c=>c[0]===counter))
    assert.ok(!JSON.stringify(sent).includes('private-'))
    assert.deepEqual(sent.filter(c=>c[2]==='market_offer_open').map(c=>c[3].surface),['catalog','bookmarks','search'])
    assert.deepEqual(sent.filter(c=>c[2]==='market_bookmark').map(c=>c[3].action),['add','remove'])
    assert.equal(sent.filter(c=>c[1]==='init').length,1)
    assert.equal(sent.filter(c=>c[1]==='hit').length,6)
    const names = await goals()
    for (const goal of ['market_view','market_search','market_code_copy','market_code_reveal','market_partner_visit','market_route',
      'market_filter','market_terms_open','market_preferences_save']) assert.equal(names.filter(n=>n===goal).length,1,goal)
    assert.equal(names.filter(n=>n==='market_more').length,2)
  })

  await t.test('Главная, прямой вход, недоступная карточка и возврат из кабинета', async () => {
    const { page, external, goals, calls, button } = await visit('/')
    const hero = page.getByRole('link',{name:/Флаувау/}).first()
    await hero.waitFor()
    await page.waitForFunction(()=>window.calls?.some(c=>c[2]==='mvp_landing_view'))
    assert.ok(external.includes(tag))
    await hero.click()
    await button('Показать промокод').waitFor()
    await page.waitForFunction(() => window.calls?.some(c=>c[2]==='market_offer_open'))
    assert.deepEqual((await goals()).filter(name=>name.startsWith('market_')),['market_view','market_link_click','market_offer_open'])
    await page.getByRole('link',{name:'Личный кабинет'}).click()
    await page.waitForURL(origin+'/app/')
    await page.waitForFunction(()=>window.calls.at(-1)[2]==='mvp_login_view')
    assert.deepEqual((await goals()).slice(-2),['market_login_click','mvp_login_view'])
    await page.goBack()
    await button('Показать промокод').waitFor()
    assert.deepEqual((await calls()).filter(c=>c[1]==='init').map(c=>c[2].webvisor),[true,false,true])
    assert.equal(external.filter(url=>url===tag).length,1)
    assert.equal((await goals()).filter(name=>name==='market_link_click').length,1)
    await page.getByRole('link',{name:'Стать партнёром'}).click()
    await page.waitForURL(origin+'/')
    assert.equal((await goals()).filter(g=>g.startsWith('market_')).at(-1),'market_signup_click')
    await page.goto(origin+'/market/?offer=private-id-0&query=private-text')
    await button('Показать промокод').waitFor()
    await page.waitForFunction(()=>window.calls?.some(c=>c[2]==='market_offer_open'))
    assert.equal((await calls()).filter(c=>c[1]==='hit').length,1)
    assert.ok(!JSON.stringify(await calls()).includes('private-'))
    await page.goto(origin+'/market/offer/beeline')
    await page.getByRole('link',{name:'Получить на сайте билайна'}).click()
    await page.waitForFunction(()=>window.calls?.some(c=>c[2]==='market_partner_visit'))
    assert.equal((await calls()).find(c=>c[2]==='market_partner_visit')[3].destination,'beeline')
    assert.ok(!(await goals()).includes('market_code_reveal'))
    await page.goto(origin+'/market/offer/missing')
    await page.getByRole('alert').waitFor()
    await page.waitForFunction(()=>window.calls?.length)
    assert.deepEqual(await goals(),['market_view'])
  })

  await t.test('Подборки, интересы, бренды и адреса', async () => {
    const { page, goals, calls, button } = await visit('/market/')
    await button('пропустить').click()
    await page.waitForFunction(()=>window.calls?.length)
    assert.equal(await page.evaluate(()=>window.calls[0][2].clickmap.filter()),true)
    await page.locator('.market-promo__link').first().click()
    await page.getByRole('link',{name:'В каталог'}).click()
    await page.locator('.market-day__link').first().click()
    await page.getByRole('link',{name:'В каталог'}).click()
    await button('выбрать любимые бренды').click()
    await button('нравится').click()
    await button('пропустить').click()
    await button('смотреть выгоды').click()
    await page.locator('a.mpref-shelf-item').first().click()
    await page.getByRole('link',{name:'В каталог'}).click()
    await button('Карта и адреса').click()
    await page.getByRole('combobox',{name:'Город'}).selectOption({label:'Москва'})
    await page.getByRole('list',{name:'Адреса предложений'}).getByRole('link').first().click()
    await button('Показать промокод').waitFor()
    const sent = await calls()
    assert.deepEqual(sent.filter(c=>c[2]==='market_offer_open').map(c=>c[3].surface),['promo','day','brands','nearby'])
    assert.ok(sent.some(c=>c[2]==='market_filter' && c[3].filter==='city'))
    assert.ok(!JSON.stringify(sent).includes('Москва'))
    assert.ok((await goals()).includes('market_panel_view'))
    await page.getByRole('link',{ name:'В раздел «Рядом»' }).click()
    await button('Закрыть карту и адреса').click()
    await page.getByRole('link',{ name:'Разместить предложение' }).click()
    assert.equal((await calls()).find(c=>c[2]==='market_signup_click')[3].destination,'campaign')
  })

  await t.test('Блокировщик, локальный запуск и отключённый JavaScript', async () => {
    const blocked = await visit('/market/offer/private-id-0',{block:true})
    await blocked.button('Показать промокод').click()
    await blocked.button('Скопировать промокод').waitFor()
    assert.ok(blocked.external.includes(tag))
    const local = await visit('/market/',{host:'http://localhost'})
    await local.button('пропустить').waitFor()
    assert.ok(!local.external.includes(tag))
    const plain = await visit('/market',{js:false})
    assert.deepEqual(plain.external,[pixel])
    const home = await visit('/',{js:false})
    assert.deepEqual(home.external,[pixel])
    assert.deepEqual((await visit('/v6/',{js:false})).external,[pixel])
    assert.deepEqual((await visit('/app/',{js:false})).external,[])
    const employee = await visit('/app/staff')
    await employee.page.getByLabel('рабочая почта').waitFor()
    assert.ok(!employee.external.includes(tag))
  })
  assert.deepEqual(errors,[])
  const expected = new Set(registeredGoals.filter(goal=>goal.startsWith('market_')))
  assert.deepEqual(new Set([...goalNames].filter(name=>name.startsWith('market_'))),expected)
})
