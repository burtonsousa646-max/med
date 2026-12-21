import { Metadata, status } from '@grpc/grpc-js'
import { CampaignFieldsError, GatewayError } from '../errors.ts'

// В ответе кабинета разрешены только известные поля формы, чтобы произвольные ключи не раскрывали данные заявки.
const publicFields = new Set([
  'reason',
  'proposal.channel',
  'proposal.activationUrl',
  'business.inn',
  'business.phone',
  'business.email',
  'business.customerName',
  'business.city',
  'business.industry',
  'business.website',
  'business.offerAccepted',
  'business.locations',
])

// У каждой точки свой индекс в форме. После него разрешаем только три поля, которые проверяет Launcher.
const locationFieldPattern = /^business\.locations\.\d+\.(?:name|address|salesPointId)$/

/** Раскрывает только известные пути и машинные коды из метаданных Launcher. */
export function decisionFailure(error: unknown): never {
  if (
    !error ||
    typeof error !== 'object' ||
    !('code' in error) ||
    error.code !== status.FAILED_PRECONDITION
  )
    throw error
  const raw =
    'metadata' in error && error.metadata instanceof Metadata
      ? error.metadata.get('campaign-fields-bin')[0]
      : undefined
  if (!Buffer.isBuffer(raw)) throw new GatewayError(422)
  let parsed: unknown
  try {
    parsed = JSON.parse(raw.toString('utf8'))
  } catch {
    throw new GatewayError(422)
  }
  const fields: Record<string, string> = {}
  if (parsed && typeof parsed === 'object') {
    for (const [key, value] of Object.entries(parsed)) {
      const isPublicField = publicFields.has(key) || locationFieldPattern.test(key)
      if (
        isPublicField &&
        typeof value === 'string' &&
        ['required', 'invalid', 'unavailable'].includes(value)
      )
        fields[key] = value
    }
  }
  if (Object.keys(fields).length) throw new CampaignFieldsError(fields)
  throw new GatewayError(422)
}
