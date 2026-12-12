import { jsonObject } from './json-data.ts'
import { beePartnersBaseUrl, beePartnersEnabled, beePartnersKey } from './beepartners.ts'
import { beePartnersSiteParser, discoverSiteAssets } from './campaign-site.ts'
import { offerAi } from './offer-ai.ts'
import { offerImage } from './offer-image.ts'
import { emptyOffer } from '../shared/campaign-offer.ts'

// Run inside the API container. No drafts, users, mail or external business sites are involved.
async function check() {
  beePartnersBaseUrl()
  if (!beePartnersEnabled || !beePartnersKey) throw new Error('Проверьте серверный ключ и OFFER_AI_PROVIDER')
  const res = await offerAi.request('/offer-ai', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'manual', category: 'Кофейня', name: 'Тестовая кофейня', request: 'Поставь заголовок «Завтраки в кофейне».',
      offer: { ...emptyOffer, title: 'Кофе с собой' }, hasImage: false, hasLogo: false,
    }),
  })
  const result = jsonObject(await res.json())
  const patch = jsonObject(jsonObject(result?.answer)?.patch)
  if (!res.ok || result?.source !== 'api' || typeof patch?.title !== 'string' || !patch.title) throw new Error(`Генерация оффера не подтверждена, HTTP ${res.status}`)
  process.stdout.write('Оффер получен от BeePartners и прошёл проверку редактора.\n')

  const expected = 'Скидка 15% на кофе по промокоду COFFEE'
  const html = '<main><h1>Меню</h1><article><h2>Скидка 15%</h2><p>на кофе</p><p>по промокоду COFFEE</p></article></main>'
  const site = await discoverSiteAssets('https://example.test', url => Promise.resolve({ url, mime: 'text/html', body: Buffer.from(html) }), true, false, beePartnersSiteParser)
  if (site.profile.offerText !== expected) throw new Error('Разбор тестовой страницы моделью не подтверждён')
  process.stdout.write('Парсер извлёк точные условия и промокод из тестовой страницы.\n')

  if (process.argv.includes('--image')) {
    const form = new FormData()
    form.set('input', JSON.stringify({ category: 'Кофейня', title: 'Завтраки в кофейне', variant: 0 }))
    const image = await offerImage.request('/offer-image', { method: 'POST', body: form })
    if (!image.ok || image.headers.get('X-Offer-Image-Source') !== 'api') throw new Error(`Генерация изображения не подтверждена, HTTP ${image.status}`)
    process.stdout.write('Изображение BeePartners прошло проверку PNG.\n')
  }
}

check().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  process.stderr.write(`${new Date().toISOString()} ${message}\n`)
  process.exitCode = 1
})
