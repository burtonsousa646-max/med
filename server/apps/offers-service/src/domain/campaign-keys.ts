/** Ссылка на принятый комплект, доступный в кабинете. */
export interface CampaignKey {
  organizationId: string
  campaignId: string
  offerId: string
}

/** Отказ сразу для всего набора, без указания недоступной записи. */
export class BatchError extends Error {
  /** Отделяет неверную форму запроса от отсутствия доступа к комплекту. */
  constructor(readonly reason: 'invalid' | 'missing') {
    super(reason)
  }
}

// PostgreSQL допускает сокращённые записи UUID. На границе RPC принимаем только полную форму с дефисами.
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Нормализует регистр до проверки дубликатов. */
function identifier(value: string) {
  const valid = uuidPattern.test(value)
  if (!valid || value === '00000000-0000-0000-0000-000000000000') throw new BatchError('invalid')
  return value.toLowerCase()
}

/** Проверяет границы пакета и уникальность полных троек до обращения к БД. */
export function campaignKeys(keys: readonly CampaignKey[]): CampaignKey[] {
  if (!keys.length || keys.length > 100) throw new BatchError('invalid')
  const seen = new Set<string>()
  return keys.map((key) => {
    const organizationId = identifier(key.organizationId)
    const campaignId = identifier(key.campaignId)
    const offerId = identifier(key.offerId)
    const tuple = [organizationId, campaignId, offerId].join(':')
    if (seen.has(tuple)) throw new BatchError('invalid')
    seen.add(tuple)
    return { organizationId, campaignId, offerId }
  })
}
