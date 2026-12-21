import { BatchError, campaignKeys, type CampaignKey } from '../domain/campaign-keys.ts'

/** Сохраняет точность PostgreSQL для моментов и исходную календарную дату для окончания по Москве. */
export interface CabinetOffer {
  key: CampaignKey
  status: 'active' | 'stopped'
  startsMicros: bigint
  end: { date: string } | { micros: bigint }
  title: string
  subtitle: string | null
  terms: string
  promoCode: string
  discountPercent: number
  activationUrl: string | null
  visualId: string
  layout: string
  background: string
  colorScheme: string
  logo: string | null
  salesPointIds: string[]
}

/** Читает один снимок в порядке входных ключей без фильтра активности витрины. */
export interface CampaignReader {
  read(sourceId: string, keys: readonly CampaignKey[]): Promise<CabinetOffer[]>
}

/** Ограничивает чтение источником из конфигурации сервера. */
export class ReadCampaignOffers {
  /** Принимает доверенный источник и порт чтения собственной БД. */
  constructor(
    private readonly sourceId: string,
    private readonly reader: CampaignReader,
  ) {}

  /** Не выдаёт частичный результат даже при отсутствии единственного ключа. */
  async execute(input: readonly CampaignKey[]) {
    const keys = campaignKeys(input)
    const items = await this.reader.read(this.sourceId, keys)
    if (items.length !== keys.length) throw new BatchError('missing')
    return items
  }
}
