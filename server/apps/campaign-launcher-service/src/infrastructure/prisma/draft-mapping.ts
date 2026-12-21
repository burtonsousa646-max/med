import type { Content, DraftView, LockedField } from '../../domain'
import type { Prisma, ProfileField } from './generated/client.ts'

/** Ограничивает историю последним решением, точки восстанавливает в исходном порядке. */
export const includeDecision = {
  decisions: {
    where: { action: 'reject' },
    orderBy: { contentRevision: 'desc' },
    take: 1,
    select: { reason: true, contentRevision: true },
  },
} satisfies Prisma.CampaignInclude

/** Отображает защищённое поле в значение перечисления PostgreSQL. */
function storedField(field: LockedField): ProfileField {
  return field === 'customerName' ? 'customer_name' : field
}

/** Преобразует агрегат в прикладной снимок без ключей дочерних таблиц. */
function view(
  row: Prisma.CampaignGetPayload<{
    include: {
      snapshot: true
      proposal: true
      locations: true
      decisions: typeof includeDecision.decisions
    }
  }>,
): DraftView {
  const b = row.snapshot
  const p = row.proposal
  const reason = row.decisions[0]?.reason
  return {
    id: row.id,
    authorId: row.authorId,
    status: row.status,
    revision: row.revision,
    contentRevision: row.contentRevision,
    ...(row.status === 'changes_required' &&
      row.decisions[0] && { rejectedRevision: row.decisions[0].contentRevision }),
    ...(row.organizationId && { organizationId: row.organizationId }),
    ...(row.status === 'changes_required' && reason && { rejectionReason: reason }),
    ...(p?.offerId && { offerId: p.offerId }),
    lockedFields:
      b?.lockedFields.map((key) => (key === 'customer_name' ? 'customerName' : key)) ?? [],
    business: {
      inn: b?.inn ?? '',
      phone: b?.phone ?? '',
      email: b?.email ?? undefined,
      customerName: b?.customerName ?? undefined,
      offerAccepted: b?.offerAccepted ?? undefined,
      businessName: b?.businessName ?? undefined,
      industry: b?.industry ?? undefined,
      city: b?.city ?? undefined,
      website: b?.website ?? undefined,
      kpp: b?.kpp ?? undefined,
      ogrn: b?.ogrn ?? undefined,
      okved: b?.okved ?? undefined,
      registryAddress: b?.registryAddress ?? undefined,
      locations: row.locations.map((l) => ({
        name: l.name ?? '',
        address: l.address ?? '',
        salesPointId: l.salesPointId ?? undefined,
      })),
    },
    proposal: {
      title: p?.title ?? undefined,
      terms: p?.terms ?? undefined,
      promoCode: p?.promoCode ?? undefined,
      discountPercent: p && p.discountPercent !== null ? Number(p.discountPercent) : undefined,
      activationUrl: p?.activationUrl ?? undefined,
      channel: p?.channel ?? undefined,
      startsOn: p?.startsOn?.toISOString().slice(0, 10),
      endsOn: p?.endsOn?.toISOString().slice(0, 10),
      regionIds: p?.regionIds ?? [],
    },
  }
}

/** Загружает по одному набору на таблицу. Запросы на одном соединении pg выполняются последовательно. */
export async function hydrate(
  tx: Prisma.TransactionClient,
  campaigns: Prisma.CampaignGetPayload<{ include: typeof includeDecision }>[],
) {
  if (!campaigns.length) return []
  const where = { campaignId: { in: campaigns.map((row) => row.id) } }
  const snapshots = await tx.businessSnapshot.findMany({ where, take: campaigns.length })
  const proposals = await tx.proposal.findMany({ where, take: campaigns.length })
  const locations = await tx.campaignLocation.findMany({ where, orderBy: { position: 'asc' } })
  const byCampaign = Map.groupBy(locations, (point) => point.campaignId)
  const businesses = new Map(snapshots.map((row) => [row.campaignId, row]))
  const offers = new Map(proposals.map((row) => [row.campaignId, row]))
  return campaigns.map((row) =>
    view({
      ...row,
      snapshot: businesses.get(row.id) ?? null,
      proposal: offers.get(row.id) ?? null,
      locations: byCampaign.get(row.id) ?? [],
    }),
  )
}

/** Явный null очищает пропущенные поля при полной замене. Служебные поля не принимаются. */
export function rows({ business: b, proposal: p }: Content, lockedFields?: LockedField[]) {
  const snapshot = {
    ...(lockedFields && { lockedFields: lockedFields.map(storedField) }),
    inn: b.inn,
    phone: b.phone,
    email: b.email ?? null,
    customerName: b.customerName ?? null,
    offerAccepted: b.offerAccepted ?? null,
    businessName: b.businessName ?? null,
    industry: b.industry ?? null,
    city: b.city ?? null,
    website: b.website ?? null,
    kpp: b.kpp ?? null,
    ogrn: b.ogrn ?? null,
    okved: b.okved ?? null,
    registryAddress: b.registryAddress ?? null,
  }
  const proposal = {
    title: p.title ?? null,
    terms: p.terms ?? null,
    promoCode: p.promoCode ?? null,
    discountPercent: p.discountPercent ?? null,
    activationUrl: p.activationUrl ?? null,
    channel: p.channel ?? null,
    startsOn: p.startsOn ? new Date(p.startsOn) : null,
    endsOn: p.endsOn ? new Date(p.endsOn) : null,
    regionIds: p.regionIds,
  }
  const locations = b.locations.map(({ name, address, salesPointId }, position) => ({
    name,
    address,
    salesPointId: salesPointId ?? null,
    position,
  }))
  return { snapshot, proposal, locations }
}
