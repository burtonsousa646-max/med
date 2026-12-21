import { createHash, randomUUIDv7 } from 'node:crypto'
import {
  applyLocks,
  FieldErrors,
  submissionErrors,
  transition,
  type DecisionAction,
  DraftError,
  initialContent,
  normalize,
  uuid,
  type Actor,
  type Content,
  type DraftView,
} from '../domain'
import { authorize, cursor, position } from './access.ts'
import type { Change, Command, Drafts, Partners } from './ports/drafts.ts'
import type { Principal, Mutation, Target } from './drafts.types.ts'

/** Отпечаток не зависит от порядка свойств и технических oneof-меток proto-loader. */
function fingerprint(value: unknown): string {
  const json = JSON.stringify(value, (_key, item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item
    return Object.fromEntries(
      Object.entries(item)
        .filter(([key]) => !key.startsWith('_'))
        .sort(([a], [b]) => a.localeCompare(b)),
    )
  })
  return createHash('sha256').update(json).digest('hex')
}

/** Подтверждает версию только для новых команд, после проверки квитанции. */
function editable(row: DraftView, revision: number) {
  if (row.revision !== revision) throw new DraftError('conflict')
  if (row.status !== 'draft' && row.status !== 'changes_required') throw new DraftError('state')
}

/** Проверяет параметры команды до открытия транзакции. */
function mutation(input: Mutation) {
  const { revision } = input
  if (!revision || revision < 1 || !Number.isSafeInteger(revision)) throw new DraftError('invalid')
  return { id: uuid(input.id), key: uuid(input.key), revision }
}

/** Сетевые вызовы отделены от локальных транзакций. */
export class DraftOperations {
  /** Получает порты доступа и хранилища конкретного экземпляра сервиса. */
  constructor(
    private readonly partners: Partners,
    private readonly db: Drafts,
  ) {}

  /** Читает доступную версию независимо от этапа согласования. */
  async get(target: Target) {
    const actor = await authorize(this.partners, target.actor, 'read')
    return this.db.get(actor, uuid(target.id))
  }

  /** Применяет фильтр по актуальному членству на каждой странице. */
  async list(principal: Principal | undefined, limit: number, after?: string) {
    const actor = await authorize(this.partners, principal, 'read')
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new DraftError('invalid')
    const { items, next } = await this.db.list(
      actor,
      limit,
      after === undefined ? undefined : position(after),
    )
    return { items, ...(next && { nextCursor: cursor(next) }) }
  }

  /** Снимок Partners фиксируется ровно один раз, после проверки ключа. */
  async create(principal: Principal | undefined, key: string, input: Content) {
    const actor = await authorize(this.partners, principal, 'create')
    const data = normalize(input)
    const command: Command = {
      actorId: actor.userId,
      key: uuid(key),
      operation: 'create',
      requestHash: fingerprint(data),
    }
    return this.db.change(command, async (tx) => {
      const receipt = await tx.receipt()
      if (receipt) {
        const row = await tx.load(actor, receipt.campaignId)
        if (receipt.requestHash !== command.requestHash) throw new DraftError('conflict')

        // Повтор подтверждает команду и возвращает последнюю доступную версию без записи.
        return row
      }
      const row = await tx.create(actor, randomUUIDv7(), initialContent(data, actor))
      await tx.record(row.id, row.revision)
      return row
    })
  }

  /** Заменяет содержимое только редактируемой версии, используя сохранённые блокировки. */
  async save(input: Mutation, content: Content) {
    const actor = await authorize(this.partners, input.actor, 'edit')
    const { id, key, revision } = mutation(input)
    const data = normalize(content)
    const command: Command = {
      actorId: actor.userId,
      key,
      operation: 'save',
      requestHash: fingerprint({ id, revision, data }),
    }
    return this.db.change(command, async (tx) => {
      const row = await tx.load(actor, id)
      const receipt = await tx.receipt()
      if (receipt) {
        if (receipt.campaignId !== id || receipt.requestHash !== command.requestHash)
          throw new DraftError('conflict')

        // Повтор подтверждает команду и возвращает последнюю доступную версию без записи.
        return row
      }
      editable(row, revision)
      const next = applyLocks(data, row.business, row.lockedFields)
      // Повторное автосохранение без исправлений не снимает требование доработки.
      const unchanged =
        row.status === 'changes_required' &&
        fingerprint(next) === fingerprint({ business: row.business, proposal: row.proposal })
      const updated = unchanged ? row : await tx.save(actor.userId, id, next)
      await tx.record(id, updated.revision)
      return updated
    })
  }

  /** Сначала проверяет личный черновик, затем повторяет проверку под блокировкой после RPC. */
  async bind(input: Mutation, inn: string) {
    if (!input.actor?.userId) throw new DraftError('unauthenticated')
    const actorId = uuid(input.actor.userId)
    const { id, key, revision } = mutation(input)
    if (!/^(?:[0-9]{10}|[0-9]{12})$/.test(inn)) throw new DraftError('invalid')
    if (!(await this.db.isAuthor(actorId, id))) throw new DraftError('missing')
    const command: Command = {
      actorId,
      key,
      operation: 'bind',
      requestHash: fingerprint({ id, revision, inn }),
    }
    const check = async (actor: Actor, tx: Change) => {
      const row = await tx.load(actor, id)
      if (row.authorId !== actorId) throw new DraftError('missing')
      const receipt = await tx.receipt()
      if (receipt) {
        if (receipt.campaignId !== id || receipt.requestHash !== command.requestHash)
          throw new DraftError('conflict')
        return row
      }
      editable(row, revision)
      if (
        row.organizationId ||
        (row.business.inn && row.business.inn !== inn) ||
        (actor.organizationId && actor.profile.inn !== inn)
      )
        throw new DraftError('conflict')
      return undefined
    }
    const actor = await authorize(this.partners, input.actor, 'edit')
    const replay = await this.db.change(command, (tx) => check(actor, tx))
    if (replay) return replay

    const organizationId =
      actor.organizationId ?? (await this.partners.resolveOrganization(actorId, inn))
    const current = await authorize(this.partners, input.actor, 'edit')
    if (current.organizationId !== organizationId || current.profile.inn !== inn)
      throw new DraftError('conflict')
    return this.db.change(command, async (tx) => {
      const previous = await check(current, tx)
      if (previous) return previous
      const updated = await tx.bind(id, organizationId, inn)
      await tx.record(id, updated.revision)
      return updated
    })
  }

  /** Сверяет решение и версию под блокировкой. Справочник проверяется вне транзакции. */
  async decide(input: Mutation, action: DecisionAction, reason?: string) {
    const { id, key, revision } = mutation(input)
    const permission = action === 'submit' ? 'submit' : 'approve'
    const access = async () => {
      const actor = await authorize(this.partners, input.actor, permission)
      if (!actor.organizationId || (permission === 'approve' && !actor.manager))
        throw new DraftError('forbidden')
      return actor
    }
    const actor = await access()
    const command: Command = {
      actorId: actor.userId,
      operation: 'decide',
      key,
      requestHash: fingerprint({ action, id, revision, reason: reason?.trim() }),
    }
    const inspect = async (current: Actor, tx: Change) => {
      const row = await tx.load(current, id)
      if (!row.organizationId || row.organizationId !== current.organizationId)
        throw new DraftError('missing')
      const receipt = await tx.receipt()
      if (receipt) {
        if (receipt.campaignId !== id || receipt.requestHash !== command.requestHash)
          throw new DraftError('conflict')
        return { row, decision: undefined }
      }
      if (row.revision !== revision) throw new DraftError('conflict')
      return { row, decision: transition(row, action, reason) }
    }
    if (action === 'submit') {
      const { row, decision } = await this.db.change(command, (tx) => inspect(actor, tx))
      if (!decision) return row
      if (!row.organizationId) throw new DraftError('missing')
      const fields = submissionErrors(row)
      if (row.business.inn !== actor.profile.inn) fields['business.inn'] = 'invalid'
      if (row.proposal.channel === 'offline') {
        for (const [index, point] of row.business.locations.entries()) {
          if (
            point.salesPointId &&
            !(await this.partners.activePoint(row.organizationId, point.salesPointId))
          )
            fields['business.locations.' + String(index) + '.salesPointId'] = 'unavailable'
        }
      }
      if (Object.keys(fields).length) throw new FieldErrors(fields)
    }
    const current = action === 'submit' ? await access() : actor
    return this.db.change(command, async (tx) => {
      const { row, decision } = await inspect(current, tx)
      if (!decision) return row
      const updated = await tx.decide(row, decision)
      await tx.record(id, updated.revision)
      return updated
    })
  }

  /** Проверяет авторство или роль менеджера и сохраняет только квитанцию удаления. */
  async remove(input: Mutation) {
    const actor = await authorize(this.partners, input.actor, 'delete')
    const { id, key, revision } = mutation(input)
    const command: Command = {
      actorId: actor.userId,
      key,
      operation: 'delete',
      requestHash: fingerprint({ id, revision, organizationId: actor.organizationId }),
    }
    await this.db.change(command, async (tx) => {
      const receipt = await tx.receipt()
      if (receipt) {
        if (receipt.campaignId !== id || receipt.requestHash !== command.requestHash)
          throw new DraftError('conflict')
        return
      }
      const row = await tx.load(actor, id)
      if (
        row.authorId !== actor.userId &&
        !(actor.manager && row.organizationId === actor.organizationId)
      )
        throw new DraftError('forbidden')
      editable(row, revision)
      await tx.remove(id)
      await tx.record(id, revision)
    })
  }
}
