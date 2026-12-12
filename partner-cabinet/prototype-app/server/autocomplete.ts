import { hasControlCharacters, jsonArray, jsonObject, requestObject } from './json-data.ts'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { serve } from '@hono/node-server'
import { fileURLToPath } from 'node:url'
import { innError, normalizeBusinessWebsite, type BusinessProfile } from '../shared/campaign-business.ts'
import type { RegistryDetails } from '../shared/partner-details.ts'

// shortcut: common sectors when DaData omits the name; use a full classifier if coverage needs to grow.
const categories: Record<string, string> = {
  '45': 'автобизнес', '46': 'оптовая торговля', '47': 'розничная торговля',
  '55': 'гостиницы и размещение', '56': 'кафе и рестораны', '62': 'разработка и ИТ',
  '63': 'информационные услуги', '64': 'финансовые услуги', '68': 'недвижимость',
  '69': 'юридические и бухгалтерские услуги', '73': 'реклама и маркетинг', '74.20': 'фотоуслуги',
  '79': 'туризм', '81.2': 'уборка и клининг', '85': 'обучение', '86': 'медицина',
  '93.1': 'спорт и фитнес', '93.2': 'развлечения и отдых', '95': 'ремонт техники',
  '96.02': 'парикмахерские и салоны красоты',
}

export function createAutocomplete({ token = () => process.env.DADATA_API_KEY, request = fetch, saveRegistry }: { token?: () => string | undefined; request?: typeof fetch; saveRegistry?: (inn: string, details: RegistryDetails | null) => void } = {}) {
  const router = new Hono().basePath('/api')
  router.get('/health', c => c.json({ status: 'ok' }))
  let recent: number[] = []
  const lookup = async (c: Context) => {
    c.header('Cache-Control', 'no-store')
    let input: unknown
    try { input = await c.req.json() } catch { return c.json({ message: 'Не удалось прочитать ИНН.' }, 400) }
    const inn = typeof input === 'object' && input !== null && 'inn' in input && typeof input.inn === 'string' ? input.inn : ''
    const byName=c.req.path.endsWith('/party')
    const query=byName&&input&&typeof input==='object'&&'query' in input&&typeof input.query==='string'?input.query.trim():''
    if(byName && (query.length<2||query.length>120))return c.json({message:'Введите от 2 до 120 символов названия.'},400)
    if (!byName && innError(inn)) return c.json({ message: innError(inn) }, 400)
    const key = token()
    if (!key) return c.json({ message: 'Поиск сейчас недоступен. Попробуйте позже или заполните данные вручную.' }, 503)
    recent = recent.filter(at => Date.now() - at < 60_000)
    if (recent.length >= 30) return c.json({ message: 'Слишком много запросов. Попробуйте через минуту.' }, 429)
    recent.push(Date.now())
    try {
      const operation=byName?'suggest':'findById'
      const response = await request('https://suggestions.dadata.ru/suggestions/api/4_1/rs/'+operation+'/party', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Token ${key}` },
        body: JSON.stringify(byName?{query,status:['ACTIVE'],branch_type:'MAIN',count:6}:{ query: inn, ...(inn.length === 10 ? { branch_type: 'MAIN' } : { type: 'INDIVIDUAL' }), count: 1 }),
        signal: AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(8000)]), redirect: 'error',
      })
      if (!response.ok) return c.json({ message: 'Не удалось загрузить бизнес. Повторите поиск или заполните данные вручную.' }, 502)
      const suggestions = jsonObject(await response.json())?.suggestions
      if (!jsonArray(suggestions)) throw new Error('Invalid provider response')
      if(byName){
        const companies: {inn:string;name:string;address:string}[]=[]
        for (const raw of suggestions.slice(0, 6)) {
          const suggestion = jsonObject(raw)
          const data = jsonObject(suggestion?.data)
          const inn = data?.inn
          const value = suggestion?.value
          if (typeof inn !== 'string' || innError(inn) || jsonObject(data?.state)?.status !== 'ACTIVE'
            || typeof value !== 'string' || companies.some(company => company.inn === inn)) continue
          const address = jsonObject(data?.address)?.value
          companies.push({ inn, name: value.slice(0, 200), address: typeof address === 'string' ? address.slice(0, 200) : '' })
        }
        return c.json({companies})
      }
      const suggestion = jsonObject(suggestions[0])
      const item = jsonObject(suggestion?.data)
      if (!item) {
        saveRegistry?.(inn, null)
        return c.json({ message: 'Бизнес с таким ИНН не найден. Проверьте номер или заполните данные вручную.' }, 404)
      }
      const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''
      const names = jsonObject(item.name)
      const name = text(names?.short_with_opf) || text(suggestion?.value) || text(names?.full_with_opf)
      if (item.inn !== inn || !name) throw new Error('Mismatched company')
      if (jsonObject(item.state)?.status !== 'ACTIVE') {
        saveRegistry?.(inn, null)
        return c.json({ message: 'Статус бизнеса требует проверки. Укажите действующий ИНН.' }, 409)
      }
      const address = jsonObject(item.address)
      const addr = jsonObject(address?.data)
      const okved = text(item.okved)
      const mainActivity = jsonArray(item.okveds)
        ? item.okveds.map(jsonObject).find(activity => activity?.main === true && (!okved || activity.code === okved))
        : undefined
      const code = okved || text(mainActivity?.code)
      const group = code.split('.').slice(0, 2).join('.')
      const category = text(mainActivity?.name) || categories[group] || categories[group.slice(0, 4)] || categories[code.slice(0, 2)] || ''
      const website = jsonArray(item.sites)
        ? item.sites.map(site => normalizeBusinessWebsite(text(jsonObject(jsonObject(site)?.data)?.domain))).find(Boolean)
        : undefined
      const profile: BusinessProfile = {
        inn, name: name.slice(0,80), category: category.slice(0,100), ...(website && { website }),
        city: (text(addr?.city) || text(addr?.settlement) || text(addr?.region)).slice(0,80),
        registeredAddress: text(address?.value).slice(0,200), source: 'dadata',
      }
      const taxSystem = jsonObject(item.finance)?.tax_system
      const management = jsonObject(item.management)
      saveRegistry?.(inn, {
        ...(typeof taxSystem === 'string' && { taxSystem: taxSystem.slice(0, 100) }),
        legalName: (text(names?.full_with_opf) || (inn.length === 12 ? name : '')).slice(0, 500),
        kpp: inn.length === 10 && /^\d{9}$/.test(text(item.kpp)) ? text(item.kpp) : '',
        ogrn: (inn.length === 10 ? /^\d{13}$/ : /^\d{15}$/).test(text(item.ogrn)) ? text(item.ogrn) : '',
        legalAddress: (text(addr?.source) || text(address?.unrestricted_value) || text(address?.value)).slice(0, 500),
        manager: text(management?.name).slice(0, 150),
        managerRole: text(management?.post).slice(0, 150),
        okved: code.slice(0, 20),
        checkedAt: Date.now(),
        requiresReview: Boolean(item.invalid || address?.invalidity || addr?.qc === 1 || addr?.qc === 3),
      })
      return c.json({ profile })
    } catch {
      return c.json({ message: 'Поиск не ответил вовремя. Повторите попытку или заполните данные вручную.' }, 502)
    }
  }
  const limit = bodyLimit({ maxSize: 1024, onError: c => c.json({ message: 'Слишком большой запрос' }, 413) })
  // Подсказки при наборе не должны расходовать лимит поиска компании по ИНН.
  let addressRequests: number[] = []
  router.post('/autocomplete/address', limit, async c => {
    c.header('Cache-Control', 'no-store')
    const body = await requestObject(c.req)
    const query = typeof body?.query === 'string' ? body.query.trim() : ''
    if (query.length < 3 || query.length > 200 || hasControlCharacters(query, false))
      return c.json({ message: 'Введите от 3 до 200 символов адреса.' }, 400)
    const unavailable = {message: 'Подсказки недоступны. Введите адрес вручную.'}
    const key = token()
    if (!key) return c.json(unavailable, 503)
    const now = Date.now()
    addressRequests = addressRequests.filter(at => now - at < 60_000)
    if (addressRequests.length >= 90) return c.json(unavailable, 429)
    addressRequests.push(now)
    try {
      const response = await request('https://suggestions.dadata.ru/suggestions/api/4_1/rs/suggest/address', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Token '+key },
        body: JSON.stringify({query, count: 6}),
        signal: AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(4500)]), redirect: 'error',
      })
      if (!response.ok) return c.json(unavailable, response.status === 429 ? 429 : 502)
      const suggestions = jsonObject(await response.json())?.suggestions
      if (!jsonArray(suggestions)) return c.json(unavailable, 502)
      const addresses: string[] = []
      for (const item of suggestions.slice(0, 6)) {
        const raw = jsonObject(item)?.value
        if (typeof raw !== 'string') continue
        const value = raw.trim().replace(/\s+/g, ' ')
        if (value && value.length <= 200 && !addresses.some(a => a.toLowerCase() === value.toLowerCase())) addresses.push(value)
      }
      return c.json({ addresses })
    } catch {
      return c.json(unavailable, 502)
    }
  })
  router.post('/autocomplete/inn', limit, lookup)
  router.post('/autocomplete/party', limit, lookup)
  router.post('/business/lookup', limit, lookup)
  return router
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.AUTOCOMPLETE_PORT ?? 8788)
  const hostname = process.env.AUTOCOMPLETE_HOST ?? '127.0.0.1'
  const { savePartnerRegistry } = await import('./partner-registry.ts')
  serve({ fetch: createAutocomplete({ saveRegistry: savePartnerRegistry }).fetch, port, hostname }, () => { process.stdout.write(`Autocomplete: http://${hostname}:${port}/api\n`) })
}
