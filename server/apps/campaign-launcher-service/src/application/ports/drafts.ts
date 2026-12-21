import type { Actor, Content, Decision, DraftView, LockedField } from '../../domain'

export const PARTNERS = Symbol('Partners')
export const DRAFTS = Symbol('Drafts')

/** Читает подтверждённый профиль и действующие полномочия на каждом вызове. */
export interface Partners {
  activePoint(organizationId: string, salesPointId: string): Promise<boolean>
  resolveOrganization(userId: string, inn: string): Promise<string>
  current(userId: string): Promise<Actor>
}

/** Позиция в списке по убыванию времени и UUID. */
export interface Position {
  updatedAt: Date
  id: string
}

/** Уникальная команда в пределах инициатора и операции. */
export interface Command {
  actorId: string
  operation: 'create' | 'save' | 'delete' | 'bind' | 'decide'
  key: string
  requestHash: string
}

/** Операции одной транзакции после сериализации одинаковых ключей команды. */
export interface Change {
  /** Читает результат ранее завершённой команды. */
  receipt(): Promise<{ campaignId: string; requestHash: string } | null>
  /** Блокирует запись и проверяет область доступа. */
  load(actor: Actor, id: string): Promise<DraftView>
  /** Сохраняет полный первый снимок. */
  create(
    actor: Actor,
    id: string,
    data: Content & { lockedFields: LockedField[] },
  ): Promise<DraftView>
  /** Заменяет редактируемые данные, сохраняя авторство. */
  save(editorId: string, id: string, data: Content): Promise<DraftView>
  /** Фиксирует связь и защищает подтверждённый ИНН. */
  bind(id: string, organizationId: string, inn: string): Promise<DraftView>
  decide(row: DraftView, decision: Decision): Promise<DraftView>
  /** Каскадно удаляет содержимое. */
  remove(id: string): Promise<void>
  /** Фиксирует результат без хранения персональных данных. */
  record(id: string, revision: number): Promise<void>
}

/** Единица работы и чтение с ограничением области до пагинации. */
export interface Drafts {
  isAuthor(userId: string, id: string): Promise<boolean>
  get(actor: Actor, id: string): Promise<DraftView>
  list(
    actor: Actor,
    limit: number,
    after?: Position,
  ): Promise<{ items: DraftView[]; next?: Position }>
  change<T>(command: Command, write: (tx: Change) => Promise<T>): Promise<T>
}
