import { createHash, randomUUIDv7 } from 'node:crypto'
import {
  applyLocks,
  DraftError,
  initialContent,
  normalize,
  uuid,
  type Content,
  type DraftView,
} from '../domain'
import { authorize, cursor, position } from './access.ts'
import type { Command, Drafts, Partners } from './ports/drafts.ts'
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

/** Пять операций кабинета. Сетевые вызовы выполняются до локальной транзакции. */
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
      const updated = await tx.save(
        actor.userId,
        id,
        applyLocks(data, row.business, row.lockedFields),
      )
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
