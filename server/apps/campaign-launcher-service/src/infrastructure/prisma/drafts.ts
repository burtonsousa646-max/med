import { randomUUIDv7 } from 'node:crypto'
import type { Change, Command, Drafts, Position } from '../../application'
import { DraftError, type Actor } from '../../domain'
import type { Prisma, PrismaClient } from './generated/client.ts'
import { includeDecision, rows, hydrate } from './draft-mapping.ts'

/** После привязки даже автору требуется действующее членство. */
function scope(actor: Actor): Prisma.CampaignWhereInput {
  const personal = { authorId: actor.userId, organizationId: null }
  return actor.organizationId
    ? { OR: [personal, { organizationId: actor.organizationId }] }
    : personal
}

/** Для одной кампании ожидается ровно один агрегат даже при пустом предложении. */
async function hydrateOne(
  tx: Prisma.TransactionClient,
  row: Prisma.CampaignGetPayload<{ include: typeof includeDecision }>,
) {
  const [draft] = await hydrate(tx, [row])
  if (!draft) throw new Error('Не удалось прочитать сохранённую кампанию')
  return draft
}

/** Скрывает отсутствие и чужую принадлежность за одним результатом. */
async function read(tx: Prisma.TransactionClient, actor: Actor, id: string) {
  const row = await tx.campaign.findFirst({
    where: { id, ...scope(actor) },
    include: includeDecision,
  })
  if (!row) throw new DraftError('missing')
  return hydrateOne(tx, row)
}

/** Команды выполняются внутри одной транзакции с квитанцией. */
function changePort(tx: Prisma.TransactionClient, command: Command): Change {
  const { actorId, operation, key } = command
  return {
    receipt: () =>
      tx.commandReceipt.findUnique({
        where: { actorId_operation_key: { actorId, operation, key } },
      }),
    async load(actor, id) {
      await tx.$queryRaw`SELECT id FROM campaigns WHERE id=${id}::uuid AND
        ((organization_id IS NULL AND author_id=${actor.userId}::uuid)
        OR organization_id=${actor.organizationId ?? null}::uuid) FOR UPDATE`
      return read(tx, actor, id)
    },
    async create(actor, id, data) {
      const { snapshot, proposal, locations } = rows(data, data.lockedFields)
      const row = await tx.campaign.create({
        data: {
          id,
          authorId: actor.userId,
          editorId: actor.userId,
          organizationId: actor.organizationId ?? null,
          snapshot: { create: snapshot },
          proposal: { create: proposal },
          locations: { create: locations },
        },
        include: includeDecision,
      })
      return hydrateOne(tx, row)
    },
    async save(editorId, id, data) {
      const { snapshot, proposal, locations } = rows(data)
      await tx.campaignLocation.deleteMany({ where: { campaignId: id } })
      const row = await tx.campaign.update({
        where: { id },
        data: {
          editorId,
          revision: { increment: 1 },
          contentRevision: { increment: 1 },
          approvedRevision: null,
          snapshot: { upsert: { create: snapshot, update: snapshot } },
          proposal: { upsert: { create: proposal, update: proposal } },
          locations: { create: locations },
        },
        include: includeDecision,
      })
      return hydrateOne(tx, row)
    },
    async bind(id, organizationId, inn) {
      const row = await tx.campaign.update({
        where: { id, organizationId: null },
        data: {
          organizationId,
          revision: { increment: 1 },
          snapshot: { update: { inn, lockedFields: { push: 'inn' } } },
        },
        include: includeDecision,
      })
      return hydrateOne(tx, row)
    },
    async decide(row, decision) {
      const updated = await tx.campaign.update({
        where: { id: row.id, revision: row.revision },
        data: {
          status: decision.status,
          revision: { increment: 1 },
          approvedRevision: decision.action === 'approve' ? row.contentRevision : null,
          ...(decision.action === 'submit' &&
            !row.offerId && { proposal: { update: { offerId: randomUUIDv7() } } }),
          decisions: {
            create: {
              id: randomUUIDv7(),
              actorId,
              action: decision.action,
              contentRevision: row.contentRevision,
              reason: decision.reason ?? null,
            },
          },
        },
        include: includeDecision,
      })
      return hydrateOne(tx, updated)
    },
    async remove(id) {
      await tx.campaign.delete({ where: { id } })
    },
    async record(campaignId, resultRevision) {
      await tx.commandReceipt.create({ data: { ...command, campaignId, resultRevision } })
    },
  }
}

/** Обеспечивает согласованный снимок для чтений и последовательную обработку повтора. */
export class PrismaDrafts implements Drafts {
  /** Получает собственный пул Launcher. */
  constructor(private readonly db: PrismaClient) {}

  /** Проверяет автора до обращения в Partners, не читая содержимое. */
  async isAuthor(userId: string, id: string) {
    return Boolean(
      await this.db.campaign.findFirst({ where: { id, authorId: userId }, select: { id: true } }),
    )
  }

  /** Считывает связанные данные одной версии. */
  get(actor: Actor, id: string) {
    return this.db.$transaction((tx) => read(tx, actor, id), { isolationLevel: 'RepeatableRead' })
  }

  /** Ограничивает доступ и применяет курсор в одном запросе до LIMIT. */
  async list(actor: Actor, limit: number, after?: Position) {
    return this.db.$transaction(
      async (tx) => {
        const result = await tx.campaign.findMany({
          where: {
            AND: [
              scope(actor),
              after
                ? {
                    OR: [
                      { updatedAt: { lt: after.updatedAt } },
                      { updatedAt: after.updatedAt, id: { lt: after.id } },
                    ],
                  }
                : {},
            ],
          },
          orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
          take: limit + 1,
          include: includeDecision,
        })
        const last = result[limit - 1]
        return {
          items: await hydrate(tx, result.slice(0, limit)),
          ...(last &&
            result.length > limit && { next: { updatedAt: last.updatedAt, id: last.id } }),
        }
      },
      { isolationLevel: 'RepeatableRead' },
    )
  }

  /** Блокировка ключа живёт до конца транзакции, включая создание до появления строки. */
  change<T>(command: Command, write: (tx: Change) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      const identity = [command.actorId, command.operation, command.key].join(':')
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${identity},0))`
      return write(changePort(tx, command))
    })
  }
}
