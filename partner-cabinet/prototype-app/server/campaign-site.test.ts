import { responseJson } from './test-response.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { campaignSite, discoverSiteAssets, publicSiteAddress, siteCandidates } from './campaign-site.ts'
import { siteOfferFields } from '../shared/offer-import.ts'
import { mergeSource, validPartnerDraft } from '../shared/partner-campaign-draft.ts'
import { offerSourceHint } from '../shared/campaign-business.ts'

const page = new URL('https://autoplus.example/services/')

void test('brand import tries the conventional favicon when the page has no logo and skips creative images',async()=>{
  const urls:string[]=[]
  const result=await discoverSiteAssets(page.href,async(url,kind)=>{
    urls.push(url.pathname)
    return Promise.resolve({url,mime:kind==='html'?'text/html':'image/x-icon',body:Buffer.from(kind==='html'?'<h1>Бренд</h1><img src="/product.png">':'fixture')})
  },false,true)
  assert.deepEqual(urls,['/services/','/favicon.ico'])
  assert.equal(result.assets[0].source,'icon')
})

void test('prefills an explicit promotion from page content and skips competing promotions', () => {
  const offer='<p>«Скидка&nbsp;15% по промокоду <b>SHOP15</b>»</p>'
  const site=(body:string)=>siteCandidates('<h1>Положение</h1><main>'+body+'</main>',page).profile
  const profile=site(offer+'<footer>Скидка 20% по промокоду FOOTER20</footer>')
  assert.deepEqual(siteOfferFields(profile),{cond:'Скидка 15%',off:'15',code:'SHOP15'})
  assert.deepEqual(siteOfferFields(site(offer+'<p>Скидка 20% по промокоду SHOP20</p>')),{})
})
const html = `
  <meta content="/cover.webp?one=1&amp;two=2" property="og:image">
  <link rel="apple-touch-icon" href="/icon.png">
  <script type="application/ld+json">{"@graph":[{"logo":{"url":"//cdn.example/brand.svg"}}]}</script>
  <!-- <img src="/comment.png"> -->
  <img class="header-logo" src="/logo.webp">
  <img data-src="tire.png" src="placeholder.png" width="800" height="600">
  <img src="/counter.gif" width="1" height="1">
  <img src="javascript:void(0)">
`

void test('extracts site brand and creative candidates in priority order', () => {
  assert.deepEqual(siteCandidates(html, page), {
    profile: { name: '', subject: '', description: '' },
    logo: ['https://cdn.example/brand.svg', 'https://autoplus.example/logo.webp', 'https://autoplus.example/icon.png'],
    brand: ['https://cdn.example/brand.svg', 'https://autoplus.example/logo.webp'],
    embeddedLogos: [],
    creative: ['https://autoplus.example/cover.webp?one=1&two=2', 'https://autoplus.example/services/tire.png'],
  })
})

void test('site discovery uses the final URL and keeps successful assets when one fails', async () => {
  const result = await discoverSiteAssets('https://example.test/', async (url, kind) => {
    if (kind === 'html') return Promise.resolve({ url: page, mime: 'text/html', body: Buffer.from(html) })
    if (!url.pathname.endsWith('brand.svg') && !url.pathname.endsWith('tire.png')) return Promise.reject(new Error('Not found'))
    return Promise.resolve({ url, mime: url.pathname.endsWith('.svg') ? 'image/svg+xml' : 'image/png', body: Buffer.from('fixture') })
  })
  assert.deepEqual(result.assets.map(asset => [asset.kind, asset.source, asset.type]), [['logo', 'brand', 'image/svg+xml'], ['creative', 'photo', 'image/png']])
})

void test('site import admits public addresses and validates input without network access', async () => {
  assert.equal(publicSiteAddress('1.1.1.1'), true)
  for (const ip of ['127.0.0.1', '192.168.0.1', '169.254.169.254', '100.64.1.1', '::1', '::ffff:127.0.0.1']) {
    assert.equal(publicSiteAddress(ip), false)
  }
  const request = (website: string) => campaignSite.request('/site-assets', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ website }),
  })
  assert.equal((await request('file:///etc/hosts')).status, 400)
  assert.equal((await request('http://127.0.0.1')).status, 422)
})

void test('an Ozon catalog homepage asks for a specific offer while product and store URLs can be imported', async () => {
  for (const website of ['ozon.ru','https://www.ozon.ru/?utm_source=partner']) {
    const response=await campaignSite.request('/site-assets',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({website,profileOnly:true})})
    assert.equal(response.status,422)
    assert.match((await responseJson<import('../src/api.gen.ts').components['schemas']['Error']>(response)).message,/главная страница Ozon/)
  }
  for (const url of ['https://ozon.ru/product/item-123/', 'https://www.ozon.ru/seller/store/', 'https://ozon.ru/t/123', 'https://shop.example/']) {
    assert.equal(offerSourceHint(new URL(url)), '')
  }
})

void test('imports inline logos before icons and ignores commented or active SVG', async () => {
  const result = await discoverSiteAssets(page.href, async (url, kind) => Promise.resolve({
    url, mime: kind === 'image' ? 'image/png' : 'text/html',
    body: Buffer.from(kind === 'image' ? 'fixture' : `
      <link rel="icon" href="/icon.png">
      <!-- <svg class="logo" viewBox="0 0 20 20"><circle r="8"/></svg> -->
      <svg id="logo-script" viewBox="0 0 20 20"><path d="M1 1"/><script>x</script></svg>
      <svg class="header-logo" viewBox="0 0 100 24"><rect width="100" height="24"/></svg>`),
  }))
  assert.deepEqual(result.assets.map(asset => asset.source), ['brand', 'icon'])
  assert.match(Buffer.from(result.assets[0].base64, 'base64').toString(), /header-logo/)
})

void test('uses the promoted page heading and brand metadata without treating scripts as content', async () => {
  const result = await discoverSiteAssets(page.href, async (url, kind) => {
    assert.equal(kind, 'html')
    return Promise.resolve({ url, mime: 'text/html', body: Buffer.from('<script>"<h1>Лишнее</h1>"</script><title>Главная</title><meta content="Зерно" property="og:site_name"><h1>Кофе <b>с собой</b></h1><meta name="description" content="Кофе &amp; завтраки">') })
  }, true)
  assert.deepEqual(result.profile, { name: 'Зерно', subject: 'Кофе с собой', description: 'Кофе & завтраки' })
  assert.deepEqual(result.assets, [])
})

void test('BeePartners adds grounded brand facts in each mode and leaves competing offers ambiguous', async () => {
  const description = 'Готовим кофе и завтраки'
  const markup = `<h1>Меню</h1><main><p>Зерно</p><p>${description}</p>
    <script>Скрытый текст</script><p>Скидка 15% по промокоду SHOP15</p>
    <p>Скидка 20% по промокоду SHOP20</p><img class="logo" src="/logo.png"><img src="/coffee.png"></main>`
  const read = async (url: URL, kind: 'html' | 'image') => Promise.resolve({
    url, mime: kind === 'html' ? 'text/html' : 'image/png',
    body: Buffer.from(kind === 'html' ? markup : 'fixture'),
  })
  for (const [profileOnly, brandOnly, assets] of [[false, false, 2], [true, false, 0], [false, true, 1]] as const) {
    const result = await discoverSiteAssets(page.href, read, profileOnly, brandOnly, async ({ lines, offerText }) => {
      assert.deepEqual(lines, ['Зерно', description])
      assert.equal(offerText, undefined)
      return Promise.resolve({ name: 'Зерно', description, offerText: 'Скидка 90% по промокоду FAKE90' })
    })
    assert.deepEqual(result.profile, { name: 'Зерно', subject: 'Меню', description })
    assert.deepEqual(siteOfferFields(result.profile), {})
    assert.equal(result.assets.length, assets)
  }
  const fallback = await discoverSiteAssets(page.href, read)
  assert.deepEqual(await discoverSiteAssets(page.href, read, false, false, async () => {
    return Promise.reject(new Error('Provider unavailable'))
  }), fallback)
  assert.deepEqual(await discoverSiteAssets(page.href, read, false, false, async () => Promise.resolve({
    name: 'Вымышленный бренд', description: 'Скидка 90% по промокоду FAKE90',
  })), fallback)
})

void test('BeePartners can confirm one split promotion verbatim, including caps, dates and restrictions', async () => {
  const promotion = (amount: string, deadline = 'до 01.12') =>
    `<div class="offer-card"><div><h2>Скидка ${amount}%</h2></div><p>на кофе ${deadline}</p><p>по промокоду COFFEE</p></div>`
  const parse = (markup: string, select: (offerText?: string) => string | undefined) => discoverSiteAssets(
    page.href, async url => Promise.resolve({ url, mime: 'text/html', body: Buffer.from('<main><h1>Меню</h1>' + markup + '</main>') }),
    true, false, async ({ offerText }) => Promise.resolve({ offerText: select(offerText) }),
  )
  const fixed = await parse(promotion('15'), quote => quote)
  assert.deepEqual(siteOfferFields(fixed.profile,'2026-12-11'), {
    cond: 'На кофе', till:'2027-12-01', code: 'COFFEE', off: '15',
  })
  const capped = await parse(promotion('до 15'), quote => quote)
  assert.deepEqual(siteOfferFields(capped.profile,'2026-12-11'), {
    cond: 'Скидка до 15% на кофе', till:'2027-12-01', code: 'COFFEE',
  })
  const rewritten = await parse(promotion('до 15'), quote => quote?.replace('до 15', '15'))
  assert.deepEqual(siteOfferFields(rewritten.profile), {})
  const ambiguous = await parse(promotion('15') + promotion('20', 'до 02.12'), quote => quote)
  assert.deepEqual(siteOfferFields(ambiguous.profile), {})
  const unrelated = await parse('<article>Скидка 15%</article><article>Промокод COFFEE</article>', quote => quote)
  assert.deepEqual(siteOfferFields(unrelated.profile), {})
  const long = await parse(promotion('15', 'до 01.12 только для новых клиентов по выходным'), quote => quote)
  assert.equal(siteOfferFields(long.profile).cond,'На кофе только для новых клиентов по выходным')
})

void test('Импорт сохраняет ограничения, промокод и календарную дату без обрезки заголовка', () => {
  const from = (offerText:string) => siteOfferFields({name:'',subject:'Меню',description:'',offerText},'2026-12-11')
  const example='Скидка 20% на первый заказ от 1 000 рублей по промокоду ВЕСНА. Только по будням с 12 до 16 часов до 30 января 2027 года.'
  const expected={cond:'На первый заказ от 1 000 рублей',terms:'Только по будням с 12 до 16 часов.',off:'20',code:'ВЕСНА',till:'2027-01-30'}
  assert.deepEqual(from(example),expected)
  for(const date of ['30.01.2027','30/01/27','2027-01-30','30 января','30.01']){
    assert.deepEqual(from(example.replace('30 января 2027 года',date).replace('по промокоду ВЕСНА','промо-код: «весна»')),expected)
  }
  assert.equal(from('Промокод SHOP12 по 31.02.2027').till,undefined)
  assert.equal(from('Скидка до 15% по промокоду МАЙ15').off,undefined)
  assert.equal(from('Промокод SHOP12 до 01.01.2028, промокод ВЕСНА до 02.05.2028').code,undefined)
  assert.equal(from('Промокод SHOP12 до 01.01.2028, промокод ВЕСНА до 02.05.2028').till,undefined)
  assert.equal(from('Промокод действует до 10.10.2028').code,undefined)
  assert.equal(from('Промокод START-123').code,undefined)
  const restrictions='Только по будням с 12 до 16 часов. '.repeat(15)+'Скидки не суммируются.'
  const pageOffer=siteCandidates('<main><article><p>Скидка 20% на кофе по промокоду COFFEE</p><p>'+restrictions+'</p><p>До 30.01.2027</p></article></main>',page)
  const imported=siteOfferFields(pageOffer.profile)
  assert.ok(imported.terms?.endsWith('Скидки не суммируются.'))
  assert.equal(imported.till,'2027-01-30')
  assert.equal(imported.code,'COFFEE')
  assert.doesNotMatch(imported.terms!,/COFFEE/)
})

void test('Автозаполнение обновляет данные сайта и сохраняет ручные правки после восстановления черновика', () => {
  const site='https://example.test/'
  const promo={code:'',off:'',cond:'',till:'2027-01-10',site}
  const terms='Только для новых клиентов. '.repeat(60)
  const result=mergeSource(promo,{terms,till:'2027-01-30',code:'COFFEE',off:'15'},site,{website:'',values:{till:promo.till}})
  const first={promo:{...promo,...result.patch},imported:result.imported}
  assert.equal(first.promo.till,'2027-01-30')
  const saved={...first,step:1,adReviewed:false,audienceReviewed:false,sourceReady:true}
  assert.equal(validPartnerDraft(saved),true)
  assert.equal(validPartnerDraft({...saved,promo:{...saved.promo,terms:'а'.repeat(6001)}}),false)
  const manual={...first.promo,code:'РУЧНОЙ',till:'2027-02-28',terms:'Авторские условия'}
  const second=mergeSource(manual,{code:'OTHER',off:'20',terms:'По будням'},site,first.imported)
  assert.deepEqual(second.patch,{off:'20'})
  assert.deepEqual(mergeSource(first.promo,{},site,first.imported).patch,{})
  const cleared={...first.promo,code:'',terms:'',till:''}
  const next=mergeSource(cleared,{code:'PROMO',terms:'Снова с сайта',till:'2027-01-15'},site,first.imported)
  assert.deepEqual(next.patch,{})
  assert.deepEqual(mergeSource(cleared,{terms:'Ещё раз',code:'NEWCODE'},site,next.imported).patch,{})
  assert.equal(validPartnerDraft({...saved,imported:next.imported}),true)
})

void test('У импортированной акции остаются ограничения из соседних абзацев и длинного описания сайта', () => {
  const heading='Скидка 15% на кофе по промокоду BEANS'
  const limit='Только по будням с 10 до 12 часов.'
  const html='<main><p>'+heading+'</p><p>'+limit+'</p><p>Акция действует до 30.01.2099</p><p>Контакты</p></main>'
  assert.deepEqual(siteOfferFields(siteCandidates(html,page).profile),{
    code:'BEANS',off:'15',cond:'На кофе',terms:limit,till:'2099-01-30',
  })
  const description=heading+'. '+limit.repeat(12)+' До 30.01.2099'
  const fromMeta=siteOfferFields(siteCandidates('<meta name="description" content="'+description+'">',page).profile)
  assert.equal(fromMeta.till,'2099-01-30')
  assert.equal(fromMeta.terms,limit.repeat(12))
})
