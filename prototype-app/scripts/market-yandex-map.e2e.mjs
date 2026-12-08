// Из prototype-app: node --test scripts/market-yandex-map.e2e.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const point = {latitude:55.75, longitude:37.62}
const offerId = 'beef0000-0000-5000-8000-000000001512'
const addresses = [
  {address:'Москва, ул. Садовая, 1',point,group:'food'},
  {address:'Самара, ул. Полевая, 2',point:{latitude:53.18,longitude:50.11},group:'grocery'},
  {address:'Самара, ул. Садовая, 3',group:'food'},
].map(item=>({...item,offerId,brand:'Кофейня',title:'Кофе',benefit:'−10%',image:''}))

function localSdk(showTiles) {
  class YMapMarker {constructor(options,element) {this.element=element; this.options=options}}
  class YMapListener {constructor(options) {Object.assign(this,options)}}
  class YMapDefaultSchemeLayer {static defaultProps={source:'scheme'}}
  class YMapDefaultFeaturesLayer {}
  class YMap {
    constructor(host,options) {
      this.element=document.createElement('div')
      host.append(this.element)
      this.setLocation(options.location)
    }
    setLocation(location) {
      this.center=location.center ?? location.bounds[0]
      this.zoom=location.zoom ?? 8
      window.mapCamera=location
    }
    addChild(child) {
      if (child.element) {
        child.element.dataset.coords=JSON.stringify(child.options.coordinates)
        this.element.append(child.element)
      }
      if (child.onStateChanged && showTiles) queueMicrotask(()=>child.onStateChanged({
        getLayerState:(id,type)=>id==='scheme:ground' && type==='tile' ? {tilesLoaded:1,tilesReady:1,tilesTotal:1}:undefined,
      }))
    }
    removeChild(child) {child.element?.remove()}
    destroy() {this.element.remove()}
  }
  window.ymaps3={YMap,YMapListener,YMapDefaultSchemeLayer,YMapDefaultFeaturesLayer,YMapMarker,ready:Promise.resolve()}
}

test('Яндекс Карты — подключение, адреса, геолокация и резерв публичной витрины', {timeout:120_000}, async t=>{
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
  t.after(()=>browser.close())
  for (const configured of [false,true]) {
    const vite = await createServer({logLevel:'error', envFile:false, server:{port:0,host:'127.0.0.1',open:false,hmr:false},
      define:{'import.meta.env.VITE_MARKET_MAP_ENABLED':JSON.stringify('true'),'import.meta.env.VITE_YANDEX_MAPS_API_KEY':JSON.stringify(configured ? 'local-sdk-double' : '')}})
    await vite.listen()
    try {
      const base = 'http://127.0.0.1:'+vite.httpServer.address().port
      for (const scenario of configured ? ['working','offline','ready-rejected','tile-timeout'] : ['no-key']) {
        await t.test(scenario,async()=>{
          const ctx = await browser.newContext({viewport:{width:390,height:844},permissions:['geolocation'],geolocation:{latitude:55.76,longitude:37.61}})
          try {
            let scripts=0
            await ctx.route('**/*',async route=>{
              const url=new URL(route.request().url())
              if (url.hostname==='api-maps.yandex.ru') {
                scripts++
                if (scenario==='offline') return route.abort()
                if (scenario==='ready-rejected' && scripts===1)
                  return route.fulfill({contentType:'text/javascript',body:"window.ymaps3={ready:Promise.resolve().then(()=>{throw Error('Тестовая ошибка SDK')})}"})
                return route.fulfill({contentType:'text/javascript',body:'('+localSdk.toString()+')('+String(scenario!=='tile-timeout')+')'})
              }
              if (url.origin!==base) return route.abort()
              if (url.pathname==='/api/market/nearby') return route.fulfill({json:{items:addresses}})
              if (url.pathname.startsWith('/api/')) return route.fulfill({json:{items:[],more:false,categories:{}}})
              return route.continue()
            })
            const page=await ctx.newPage()
            page.setDefaultTimeout(13_000)
            await page.goto(base+'/market/')
            await page.getByRole('button',{name:'пропустить',exact:true}).click()
            const section=page.locator('section.published-nearby')
            await section.getByText(addresses[2].address,{exact:true}).waitFor()
            if (scenario!=='working') {
              await section.locator('.leaflet-container').waitFor()
              assert.equal(scripts, configured ? 1:0)
              await section.getByRole('button',{name:'Карта и адреса'}).click()
              const list=page.getByRole('list',{name:'Адреса предложений',exact:true})
              await list.getByText(addresses[2].address,{exact:true}).waitFor()
              if (scenario==='ready-rejected') {
                await page.getByRole('button',{name:'Приблизить',exact:true}).and(page.locator('.yandex-offer-zoom button')).waitFor()
                assert.equal(scripts,2)
              }
              if (scenario==='offline' || scenario==='no-key') {
                await page.getByText('Не удалось загрузить карту',{exact:true}).waitFor()
                assert.equal(await list.getByRole('link').count(),3)
              }
              return
            }
            await section.locator('.yandex-offer-pin').first().waitFor()
            assert.equal(await section.locator('.yandex-offer-pin').count(),2)
            assert.equal(await section.locator('button.yandex-offer-pin').count(),0)
            await section.locator('.yandex-offer-canvas').click({position:{x:190,y:130}})
            const dialog=page.getByRole('dialog',{name:'рядом',exact:true})
            await dialog.getByRole('button',{name:'Приблизить',exact:true}).click()
            assert.equal(await page.evaluate(()=>window.mapCamera.zoom),9)
            const groups=dialog.getByRole('group',{name:'Категории рядом'})
            await groups.getByRole('button',{name:/еда и кофе/i}).click()
            assert.equal(await dialog.locator('button.yandex-offer-pin').count(),1)
            assert.equal(await dialog.getByRole('listitem').count(),2)
            await groups.getByRole('button',{name:'Всё',exact:true}).click()
            await dialog.getByLabel('Город',{exact:true}).selectOption('Москва')
            const marker=dialog.getByRole('button',{name:'Кофейня — '+addresses[0].address,exact:true})
            assert.deepEqual(JSON.parse(await marker.getAttribute('data-coords')),[37.62,55.75])
            assert.equal(await dialog.locator('button.yandex-offer-pin').count(),1)
            await dialog.getByRole('button',{name:'Моё местоположение'}).click()
            await dialog.getByRole('img',{name:'Ваше местоположение'}).waitFor()
            assert.deepEqual(await page.evaluate(()=>window.mapCamera.bounds),[[37.61,55.76],[37.62,55.75]])
            await marker.focus()
            await page.keyboard.press('Enter')
            await page.waitForURL('**/market/offer/'+offerId+'*')
            await page.goBack()
            await dialog.getByRole('list',{name:'Адреса предложений',exact:true}).waitFor()
            assert.equal(scripts,1)
          } finally {await ctx.close()}
        })
      }
    } finally {await vite.close()}
  }
})
