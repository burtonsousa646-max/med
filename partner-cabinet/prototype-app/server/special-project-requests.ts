import { hasControlCharacters } from './json-data.ts'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { SendMailOptions } from 'nodemailer'
import { platformName } from '../shared/brand.ts'
import { contractMailbox } from '../shared/partner-campaign-draft.ts'
import { db } from './db.ts'

type ProjectRequest = { id: string; company: string; email: string; brief: string }
type QueuedRequest = ProjectRequest & { consent_at: number; mail_attempts: number }

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const emailAddress = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i

// Общий лимит для формы. Увеличить после оценки потока заявок.
const rateWindow = 10 * 60_000
const rateLimit = 30
const findRequest = db.prepare('select id, company, email, brief from v6_special_project_requests where id = ?')
const saveRequest = db.prepare(`
  insert into v6_special_project_requests (id, company, email, brief, consent_at, mail_next_at)
  select ?, ?, ?, ?, ?, ?
  where (select count(*) from v6_special_project_requests where consent_at > ?) < ?
  on conflict (id) do nothing
`)
const firstRecent = db.prepare('select min(consent_at) as first_at from v6_special_project_requests where consent_at > ?')

const limitBody = bodyLimit({
  maxSize: 16 * 1024,
  onError: c => c.json({ message: 'Слишком большой запрос.' }, 413),
})

export const specialProjectRequests = new Hono().post('/special-project-requests', limitBody, async c => {
  const invalid = (message: string) => c.json({ message }, 400)
  if (c.req.header('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return invalid('Отправьте заявку в формате JSON.')
  }
  const data = await c.req.json<Record<string, unknown> | null>().catch(() => null)
  if (!data || typeof data.requestId !== 'string' || !uuid.test(data.requestId)) {
    return invalid('Неверный идентификатор заявки.')
  }
  if (typeof data.company !== 'string' || !data.company.trim() || Array.from(data.company).length > 160 || hasControlCharacters(data.company)) {
    return invalid('Введите название компании длиной до 160 символов.')
  }
  if (typeof data.email !== 'string' || data.email.length > 254 || !emailAddress.test(data.email.trim())) {
    return invalid('Введите действующий адрес электронной почты.')
  }
  if (data.brief !== undefined && (typeof data.brief !== 'string' || Array.from(data.brief).length > 2000)) {
    return invalid('Сократите описание задачи до 2000 символов.')
  }
  if (data.consent !== true) return invalid('Подтвердите согласие на обработку персональных данных.')

  const id = data.requestId.toLowerCase()
  const company = data.company.trim()
  const email = data.email.trim()
  const brief = data.brief?.trim() ?? ''
  const now = Date.now()
  const saved = saveRequest.run(id, company, email, brief, now, now, now - rateWindow, rateLimit)
  const response = { id, status: 'accepted' as const }
  if (saved.changes) return c.json(response, 201)

  const existing = findRequest.get(id) as ProjectRequest | undefined
  if (existing) {
    if (existing.company === company && existing.email === email && existing.brief === brief) return c.json(response, 200)
    return c.json({ message: 'Этот идентификатор уже использован для другой заявки.' }, 409)
  }

  const oldest = firstRecent.get(now - rateWindow)?.first_at
  const retryAfter = typeof oldest === 'number' ? oldest + rateWindow - now : rateWindow
  c.header('Retry-After', String(Math.ceil(retryAfter / 1000)))
  return c.json({ message: 'Слишком много заявок. Попробуйте чуть позже.' }, 429)
})

const claimMail = db.prepare(`
  update v6_special_project_requests set mail_attempts = mail_attempts + 1, mail_next_at = ?
  where id = (select id from v6_special_project_requests where mail_sent_at is null and mail_next_at <= ? order by mail_next_at, id limit 1)
  returning id, company, email, brief, consent_at, mail_attempts
`)
const markSent = db.prepare('update v6_special_project_requests set mail_sent_at = ? where id = ? and mail_attempts = ?')
const retry = db.prepare('update v6_special_project_requests set mail_next_at = ? where id = ? and mail_attempts = ?')

export async function deliverSpecialProjectMail(from: string, send: (mail: SendMailOptions) => Promise<unknown>, now = Date.now()) {
  const request = claimMail.get(now + 10 * 60_000, now) as QueuedRequest | undefined
  if (!request) return false
  try {
    await send({
      from: { name: platformName, address: from },
      to: contractMailbox,
      replyTo: { name: '', address: request.email },
      subject: `Новая заявка на спецпроект · ${platformName}`,
      messageId: `<v6-special-project-${request.id}@${from.split('@')[1]}>`,
      text: [
        `Заявка: ${request.id}`,
        `Согласие получено: ${new Date(request.consent_at).toISOString()}`,
        `Компания: ${request.company}`,
        `Электронная почта: ${request.email}`,
        ...(request.brief ? ['', 'Описание задачи', request.brief] : []),
      ].join('\n'),
    })
  } catch {
    const delay = Math.min(60, 2 ** Math.min(request.mail_attempts - 1, 6)) * 60_000
    retry.run(now + delay, request.id, request.mail_attempts)
    process.stderr.write('Письмо о спецпроекте осталось в очереди\n')
    return false
  }
  markSent.run(Date.now(), request.id, request.mail_attempts)
  return true
}
