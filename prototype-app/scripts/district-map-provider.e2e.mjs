import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'vite'
import { chromium } from 'playwright'

// Запрос SDK перехватывается до выхода в сеть. Подложка и тайлы в тесте не загружаются.
function installSdk() {
  class Listener { constructor(options) { this.options = options } }
  class Marker { constructor(options,node) { this.options = options; this.node = node } }
  class Scheme { static defaultProps = {source:'test-scheme'} }
  class Map {
    constructor(host,options) { this.host = host; this.setLocation(options.location) }
    setLocation({center,zoom}) {
      this.center = center; this.zoom = zoom
      this.host.dataset.testZoom = String(zoom)
      this.host.dataset.testCenter = JSON.stringify(center)
    }
    addChild(entity) {
      if (entity instanceof Listener) setTimeout(()=>entity.options.onStateChanged({getLayerState:()=>({tilesReady:1,tilesLoaded:1,tilesTotal:1})}),20)
      if (entity instanceof Marker) {
        const node = entity.node
        node.dataset.testCoords = JSON.stringify(entity.options.coordinates)
        node.style.position = 'absolute'; node.style.left = '50%'; node.style.top = '50%'
        this.host.append(node)
      }
    }
    removeChild(entity) { entity.node?.remove() }
    destroy() { this.host.replaceChildren() }
  }
  window.ymaps3 = {ready:Promise.resolve(),YMap:Map,YMapListener:Listener,YMapMarker:Marker,YMapDefaultSchemeLayer:Scheme,YMapDefaultFeaturesLayer:class {}}
}

for (const mode of ['без ключа','SDK','отказ SDK']) {
  test('демокарта — '+mode,{timeout:60_000},async t=>{
    const server=await createServer({mode:'partner-demo',envFile:false,logLevel:'error',server:{host:'127.0.0.1',port:0},
      define:{'import.meta.env.VITE_MARKET_MAP_ENABLED':JSON.stringify('true'),'import.meta.env.VITE_YANDEX_MAPS_API_KEY':JSON.stringify(mode==='без ключа'?'':'local-stub')}})
    await server.listen();t.after(()=>server.close())
    const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});t.after(()=>browser.close())
    const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});page.setDefaultTimeout(10_000)
    const errors=[];const requests=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.route('https://api-maps.yandex.ru/**',route=>{
      requests.push(new URL(route.request().url()).pathname)
      return mode==='SDK' ? route.fulfill({contentType:'text/javascript',body:'('+installSdk.toString()+')()'}) : route.abort()
    })
    await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/market/')
    await page.getByRole('button',{name:'пропустить',exact:true}).click()
    const mini=page.locator('.mn-mini-stage');await mini.waitFor()
    if (mode==='SDK') {
      await page.locator('.mn-mini-stage[data-provider="yandex"]').waitFor()
      assert.ok(await mini.locator('[data-yandex-offer-key^="near-"]').count()>0)
      assert.equal(await mini.locator('.mn-attribution').isVisible(),false)
      const area=await mini.boundingBox(), opener=await mini.locator('.mn-mini-open').boundingBox()
      assert.ok(area.y+area.height-opener.y-opener.height>=28)
    } else {
      if(mode==='отказ SDK')await page.waitForFunction(()=>!document.querySelector('.mn-mini-stage .mn-yandex-host'))
      assert.ok(await mini.locator('.mn-basemap').isVisible());assert.ok(await mini.locator('.mn-attribution').isVisible())
    }
    await mini.getByRole('button',{name:'Открыть карту предложений'}).click({position:{x:40,y:50}})
    const dialog=page.getByRole('dialog',{name:'Карта предложений'});await dialog.waitFor()
    const stage=dialog.locator('.mn-stage');const rows=dialog.locator('.mn-row')
    const all=await rows.count();assert.ok(all>5)
    await dialog.getByRole('button',{name:'еда и кофе',exact:true}).click();assert.ok(await rows.count()<all)
    if(mode==='SDK') {
      const host=stage.locator('.mn-yandex-host');await dialog.locator('[data-provider="yandex"]').waitFor()
      const pins=host.locator('button[data-yandex-offer-key]');assert.equal(await pins.count(),await rows.count())
      const coordinate=JSON.parse(await pins.first().getAttribute('data-test-coords'))
      assert.ok(coordinate[0]>37.56 && coordinate[0]<37.62 && coordinate[1]>55.72 && coordinate[1]<55.76)
      const mapBounds=await host.boundingBox(),panel=await dialog.locator('.mn-sheet').boundingBox()
      assert.ok(mapBounds.y+mapBounds.height<=panel.y+1,'атрибуция SDK видна над шторкой')
      await stage.focus();await stage.press('+');const zoom=Number(await host.getAttribute('data-test-zoom'));assert.equal(zoom,17)
      await stage.press('ArrowLeft');const center=JSON.parse(await host.getAttribute('data-test-center'));assert.ok(center[0]<37.5916)
      const selected=pins.last();const id=await selected.getAttribute('data-yandex-offer-key')
      await selected.focus();await selected.press('Enter');await page.waitForURL(u=>u.pathname.endsWith('/offer/'+id))
      await page.locator('bl-offer-selections').waitFor()
      await page.goBack();await dialog.waitFor();await host.waitFor();await page.waitForFunction(id=>document.activeElement?.dataset.yandexOfferKey===id,id)
      assert.equal(Number(await host.getAttribute('data-test-zoom')),zoom)
    } else {
      assert.equal(await stage.locator('.mn-pin').count(),await rows.count())
      await stage.focus();const before=await stage.locator('.mn-world').getAttribute('style');await stage.press('ArrowLeft');assert.notEqual(await stage.locator('.mn-world').getAttribute('style'),before)
    }
    await dialog.getByRole('button',{name:'Москва',exact:true}).click();await page.getByRole('dialog',{name:'Город'}).getByRole('button',{name:'Назад'}).click()
    await dialog.getByRole('button',{name:'От центра Хамовников'}).click()
    await dialog.getByRole('button',{name:'до 500 м'}).click()
    const layer=stage.locator(mode==='SDK'?'.mn-yandex-host':'.mn-world')
    await layer.getByRole('img',{name:'Центр Хамовников'}).waitFor()
    await page.context().grantPermissions(['geolocation'])
    await page.context().setGeolocation({latitude:55.7358,longitude:37.59})
    await dialog.getByRole('button',{name:'Моё местоположение'}).click()
    await layer.getByRole('img',{name:'Ваше местоположение'}).waitFor()
    if (mode==='SDK') assert.deepEqual(JSON.parse(await layer.getAttribute('data-test-center')),[37.59,55.7358])
    await dialog.getByRole('button',{name:'Назад к витрине'}).click();await dialog.waitFor({state:'hidden'})
    assert.deepEqual(requests,mode==='без ключа'?[]:['/v3/']);assert.deepEqual(errors,[])
  })
}
