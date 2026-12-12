import { jsonObject } from './json-data.ts'
import { lookup } from 'node:dns/promises'
import { readFileSync } from 'node:fs'
import { request as https } from 'node:https'
import { Readable } from 'node:stream'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { demoOfferVariant, isOfferImageInput, type OfferImageInput } from '../shared/offer-image.ts'
import { BeePartnersBusy, beePartnersDownload, beePartnersKey, beePartnersBaseUrl, beePartnersRequest } from './beepartners.ts'
import { publicSiteAddress } from './campaign-site.ts'

const maxImage = 5 * 1024 * 1024
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex')
const publicRoot = new URL('../public/img/offer-variants/', import.meta.url)
const prompt = readFileSync(new URL('../docs/offer-image-prompt.md', import.meta.url), 'utf8').split('\n---\n')[1].trim()
const directions = ['Новый ракурс и выразительный силуэт.', 'Другая предметная композиция, мягкий боковой свет.', 'Более лаконичная композиция, другой ракурс и материалы.']
type Catalog = Record<string, { categories: string[]; files: string[] }>

export function validOfferPng(bytes: Buffer) {
  if (bytes.length < 33 || bytes.length > maxImage || !bytes.subarray(0, 8).equals(pngSignature) || bytes.toString('ascii', 12, 16) !== 'IHDR') return false
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20)
  return width >= 128 && height >= 128 && width <= 2048 && height <= 2048
}

async function readBytes(response: Response, limit: number) {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel().catch(() => {})
    throw new Error('Invalid image response')
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const part = await reader.read()
      if (part.done) break
      total += part.value.length
      if (total > limit) throw new Error('Image response too large')
      chunks.push(part.value)
    }
  } finally { await reader.cancel().catch(() => {}) }
  return Buffer.concat(chunks, total)
}

async function downloadImage(url: URL, signal: AbortSignal) {
  const addresses = await lookup(url.hostname, { family: 4, all: true })
  if (!addresses.length || addresses.some(({ address }) => !publicSiteAddress(address))) throw new Error('Invalid image host')
  return new Promise<Response>((resolve, reject) => {
    // Pin the resolved public address and make a fresh request without API credentials or redirects.
    https(url, {
      signal, agent: false, family: 4,
      lookup: (_hostname, _options, done) => { done(null, addresses[0].address, 4) },
    }, result => {
      if (result.statusCode !== 200) {
        result.destroy()
        reject(new Error('Invalid image download status'))
        return
      }
      const length = result.headers['content-length']
      resolve(new Response(Readable.toWeb(result) as ReadableStream<Uint8Array>, {
        headers: length ? { 'content-length': length } : undefined,
      }))
    }).on('error', reject).end()
  })
}

type Config = {
  provider?: string
  key?: string
  production?: boolean
  request?: typeof beePartnersRequest
  download?: typeof downloadImage
}

async function providerImage(input: OfferImageInput, key: string, signal: AbortSignal, config: Config) {
  const response = await (config.request ?? beePartnersRequest)('images/generations', {
    model: 'qwen-image',
    prompt: prompt + '\nНаправление: ' + directions[input.variant % directions.length]
      + (input.description ? '\nВ узкой витрине квадрат кадрируется по центру до 16:9. Главный предмет должен целиком помещаться в центральные 54% высоты квадрата.' : '')
      + '\nДанные оффера: ' + JSON.stringify({ category: input.category, title: input.title, description: input.description }),
    size: '1328x1328',
  }, key, signal)
  if (response.status === 429) throw new BeePartnersBusy()
  const result = JSON.parse((await readBytes(response, 8 * 1024 * 1024)).toString('utf8')) as { data?: { b64_json?: unknown; url?: unknown }[] }
  const image = result.data?.[0]
  if (typeof image?.b64_json === 'string' && /^[a-zA-Z0-9+/]+={0,2}$/.test(image.b64_json)) return Buffer.from(image.b64_json, 'base64')
  if (typeof image?.url !== 'string') throw new Error('Missing generated image')
  const base = beePartnersBaseUrl()
  const url = new URL(image.url, base)
  if (url.protocol !== 'https:' || url.port || url.username || url.password) throw new Error('Invalid image URL')
  const download = config.download ?? (url.origin === base.origin ? beePartnersDownload : downloadImage)
  return readBytes(await download(url, signal), maxImage)
}

export function createOfferImage(config: Config) {
  let active = 0, requests = 0, day = ''
  return new Hono().post('/offer-image', bodyLimit({ maxSize: maxImage + 4096, onError: c => c.json({ message: 'Изображение слишком большое' }, 413) }), async c => {
    c.header('Cache-Control', 'no-store')
    if (!c.req.header('content-type')?.startsWith('multipart/form-data;')) return c.json({ message: 'Ожидаются данные оффера' }, 415)
    let input: OfferImageInput
    let reference: File | null
    try {
      const form = await c.req.formData()
      const raw = form.get('input')
      if (typeof raw !== 'string' || raw.length > 16_384) throw new Error('Invalid input')
      const parsed: unknown = JSON.parse(raw)
      if (!isOfferImageInput(parsed)) throw new Error('Invalid input')
      input = parsed
      const image = form.get('image')
      if (image !== null && (!(image instanceof File) || image.type !== 'image/png' || !validOfferPng(Buffer.from(await image.arrayBuffer())))) throw new Error('Invalid reference')
      reference = image
    } catch { return c.json({ message: 'Проверьте сферу бизнеса, заголовок и изображение' }, 400) }

    if (config.provider === 'demo' && !config.production) {
      try {
        const catalog = JSON.parse(readFileSync(new URL('catalog.json', publicRoot), 'utf8')) as Catalog
        const file = demoOfferVariant(catalog, input)
        if (!file) return c.json({ message: 'Для этой сферы ещё нет демо-вариантов. Загрузите своё фото или подключите генерацию' }, 409)
        if (!/^[a-z0-9][a-z0-9-]*\.png$/.test(file)) throw new Error('Invalid catalog path')
        const bytes = readFileSync(new URL(file, publicRoot))
        if (!validOfferPng(bytes)) throw new Error('Invalid demo asset')
        c.header('X-Offer-Image-Source', 'demo')
        return c.body(new Uint8Array(bytes), 200, { 'Content-Type': 'image/png' })
      } catch { return c.json({ message: 'Не удалось открыть демо-креатив. Попробуйте ещё раз' }, 503) }
    }
    if (config.provider !== 'beepartners' || !config.key) return c.json({ message: 'Генерация изображений ещё не подключена. Загрузите своё фото' }, 503)
    if (reference) return c.json({ message: 'Генерация по исходному фото пока недоступна. Текущий креатив сохранён' }, 409)
    const today = new Date().toISOString().slice(0, 10)
    if (day !== today) { day = today; requests = 0 }
    // shortcut: process-local budget; move to shared storage before running multiple API instances.
    if (active >= 2 || requests >= 30) return c.json({ message: 'Генерация занята или достигнут дневной лимит. Попробуйте позже' }, 429)
    active++; requests++
    const signal = AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(120_000)])
    try {
      const bytes = await providerImage(input, config.key, signal, config)
      if (!validOfferPng(bytes) || bytes.readUInt32BE(16) < 1024 || bytes.readUInt32BE(16) !== bytes.readUInt32BE(20)) throw new Error('Invalid generated asset')
      c.header('X-Offer-Image-Source', 'api')
      return c.body(new Uint8Array(bytes), 200, { 'Content-Type': 'image/png' })
    } catch (error) {
      const reason: unknown = signal.reason
      if (signal.aborted && jsonObject(reason)?.name === 'TimeoutError' ||
          error instanceof Error && (error.name === 'TimeoutError' || ('code' in error && error.code === 'ETIMEDOUT'))) {
        return c.json({ message: 'Сервис не ответил вовремя. Повторите попытку или загрузите своё фото.' }, 504)
      }
      if (error instanceof BeePartnersBusy) return c.json({ message: 'Генерация занята. Попробуйте позже' }, 429)
      return c.json({ message: 'Не удалось создать изображение. Текущий креатив сохранён. Попробуйте ещё раз' }, 502)
    }
    finally { active-- }
  })
}

export const offerImage = createOfferImage({
  provider: process.env.OFFER_IMAGE_PROVIDER || (beePartnersKey ? 'beepartners' : process.env.NODE_ENV === 'production' ? 'off' : 'demo'),
  key: beePartnersKey,
  production: process.env.NODE_ENV === 'production',
})
