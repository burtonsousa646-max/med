import { readFileSync } from 'node:fs'
import { request } from 'node:https'
import { Readable } from 'node:stream'

export function beePartnersBaseUrl() {
  const configured = process.env.BEEPARTNERS_BASE_URL
  const base = configured && URL.canParse(configured) ? new URL(configured) : null
  if (!base || base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) {
    throw new Error('Проверьте BEEPARTNERS_BASE_URL в окружении сервера')
  }
  base.pathname = base.pathname.replace(/\/+$/, '') + '/'
  return base
}

function keyFromFile(path: string | undefined) {
  if (!path) return undefined
  try { return readFileSync(path, 'utf8').trim().replace(/^(?:key|ключ|api[-_ ]?key):\s*/i, '') || undefined }
  catch { return undefined }
}

export const beePartnersKey = process.env.BEEPARTNERS_API_KEY?.trim() || keyFromFile(process.env.BEEPARTNERS_API_KEY_FILE)
export const offerAiProvider = process.env.OFFER_AI_PROVIDER || (beePartnersKey ? 'beepartners' : 'off')
export const beePartnersEnabled = offerAiProvider === 'beepartners'

function gatewayRequest(url: URL, signal: AbortSignal, payload?: { body: object; key: string }): Promise<Response> {
  if (url.origin !== beePartnersBaseUrl().origin || url.username || url.password) throw new Error('Unexpected BeePartners origin')
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method: payload ? 'POST' : 'GET', signal,
      // The stand uses a self-signed certificate. This option applies only to its fixed origin.
      rejectUnauthorized: process.env.BEEPARTNERS_ALLOW_SELF_SIGNED !== 'true',
      headers: payload ? { Authorization: 'Bearer ' + payload.key, 'Content-Type': 'application/json' } : {},
    }, res => {
      const status = res.statusCode ?? 502
      if (status !== 200) {
        res.destroy()
        resolve(new Response(null, { status }))
        return
      }
      resolve(new Response(Readable.toWeb(res) as ReadableStream<Uint8Array>, {
        status, headers: { 'Content-Type': res.headers['content-type'] || 'application/octet-stream' },
      }))
    })
    // Сбой подключения к генератору не должен занимать всё время, отведённое на создание изображения.
    if (payload && url.pathname.endsWith('/images/generations')) req.once('socket', socket => {
      if (!socket.connecting) return
      const timer = setTimeout(() => req.destroy(new DOMException('Сервис недоступен', 'TimeoutError')), 8_000)
      const connected = () => { clearTimeout(timer) }
      socket.once('secureConnect', connected)
      req.once('close', connected)
    })
    req.on('error', reject)
    req.end(payload && JSON.stringify(payload.body))
  })
}

export function beePartnersRequest(path: 'chat/completions' | 'images/generations', body: object, key: string, signal: AbortSignal) {
  return gatewayRequest(new URL(path, beePartnersBaseUrl()), signal, { body, key })
}

export function beePartnersDownload(url: URL, signal: AbortSignal) {
  return gatewayRequest(url, signal)
}

export class BeePartnersBusy extends Error {}

export async function beePartnersJson(system: string, input: unknown, key: string, signal: AbortSignal,
  model = process.env.OFFER_AI_MODEL || 'glm-5.3-flash', send = beePartnersRequest): Promise<unknown> {
  const response = await send('chat/completions', {
    model, max_tokens: 2400, messages: [
      { role: 'system', content: system + '\nВерни только один объект JSON без пояснений.' },
      { role: 'user', content: JSON.stringify(input) },
    ],
  }, key, signal)
  if (response.status === 429) throw new BeePartnersBusy()
  if (!response.ok) throw new Error('BeePartners chat unavailable')
  const result = await response.json() as { choices?: { finish_reason?: string; message?: { content?: string } }[] }
  const choice = result.choices?.[0]
  const content = choice?.message?.content
  if (typeof content !== 'string' || (choice?.finish_reason && choice.finish_reason !== 'stop')) throw new Error('Incomplete BeePartners chat')
  const trimmed = content.trim()
  const json = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)?.[1] ?? trimmed
  return JSON.parse(json)
}
