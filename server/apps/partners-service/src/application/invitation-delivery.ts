import { randomUUID } from 'node:crypto'
import {
  NotificationChannel,
  SubmissionStatus,
  type SendNotificationResponse,
} from '@platform/contracts/notifications/v1/notifications'
import type { PartnersConfig } from '@platform/config'
import type { PartnersDatabase } from '../infrastructure/prisma/database.ts'

function template(version: number, link: string): string {
  switch (version) {
    case 1:
      return `Вас пригласили присоединиться к организации. Перейдите по ссылке: ${link}`
    default:
      throw new Error('Неизвестная версия шаблона приглашения')
  }
}

export type InvitationDeliveryIntervals = Pick<
  PartnersConfig,
  'deliveryPollIntervalMs' | 'deliveryRetryIntervalMs' | 'deliveryUnconfirmedIntervalMs'
>

export interface InvitationNotifier {
  send(
    id: string,
    email: string,
    text: string,
    expiresAt: Date,
    retryAttemptId?: string,
  ): Promise<SendNotificationResponse> | SendNotificationResponse
}

/** Доставляет сохранённые приглашения и восстанавливает неопределённые RPC повторами того же поручения. */
export class InvitationDeliveryWorker {
  private timer: ReturnType<typeof setTimeout> | undefined
  private stopped = false
  constructor(
    private readonly db: PartnersDatabase,
    private readonly notifications: InvitationNotifier,
    private readonly intervals: InvitationDeliveryIntervals,
  ) {}
  start(): void {
    this.schedule(this.intervals.deliveryPollIntervalMs)
  }
  stop(): Promise<void> {
    this.stopped = true
    clearTimeout(this.timer)
    return Promise.resolve()
  }
  private schedule(ms: number): void {
    if (this.stopped) return
    this.timer = setTimeout(() => void this.tick(), ms)
    this.timer.unref()
  }
  private async tick(): Promise<void> {
    try {
      await this.runOnce()
    } finally {
      this.schedule(this.intervals.deliveryPollIntervalMs)
    }
  }
  /** Обрабатывает не более одного готового поручения; используется также для детерминированных проверок. */
  async runOnce(): Promise<void> {
    const owner = randomUUID()
    const now = new Date()
    const rows = await this.db.$queryRaw<{ invitationId: string }[]>`
      WITH candidate AS (
        SELECT d.invitation_id FROM invitation_deliveries d JOIN invitations i ON i.id = d.invitation_id
        WHERE d.state IN ('pending','sending') AND d.next_attempt_at <= ${now}
          AND (d.lock_until IS NULL OR d.lock_until <= ${now}) AND i.role_code IS NOT NULL
          AND i.state = 'pending' AND i.expires_at > ${now}
        ORDER BY d.next_attempt_at FOR UPDATE OF d SKIP LOCKED LIMIT 1
      )
      UPDATE invitation_deliveries d SET lock_owner = ${owner}::uuid,
        lock_until = ${new Date(now.getTime() + 15000)}, updated_at = ${now}
      FROM candidate c WHERE d.invitation_id = c.invitation_id
      RETURNING d.invitation_id AS "invitationId"`
    const id = rows[0]?.invitationId
    if (!id) return
    const row = await this.db.invitationDelivery.findUnique({ where: { invitationId: id } })
    if (!row) return
    let text: string
    try {
      text = template(row.templateVersion, row.link)
    } catch {
      const failedAt = new Date()
      await this.db.invitationDelivery.updateMany({
        where: { invitationId: id, lockOwner: owner },
        data: {
          state: 'failed',
          lockOwner: null,
          lockUntil: null,
          updatedAt: failedAt,
        },
      })
      return
    }
    try {
      const response = await this.notifications.send(
        id,
        row.recipientEmail,
        text,
        row.expiresAt,
        row.retryAttemptId ?? undefined,
      )
      await this.applyResponse(id, owner, response)
    } catch {
      const now = new Date()
      await this.db.invitationDelivery.updateMany({
        where: { invitationId: id, lockOwner: owner },
        data: {
          state: 'sending',
          nextAttemptAt: new Date(now.getTime() + this.intervals.deliveryRetryIntervalMs),
          lockOwner: null,
          lockUntil: null,
          updatedAt: now,
        },
      })
    }
  }
  private async applyResponse(
    id: string,
    owner: string,
    response: SendNotificationResponse,
  ): Promise<void> {
    const emailResults = response.results.filter(
      (item) => item.channel === NotificationChannel.NOTIFICATION_CHANNEL_EMAIL,
    )
    const now = new Date()
    const result = emailResults[0]
    if (
      !result ||
      emailResults.length !== 1 ||
      response.results.length !== 1 ||
      response.dispatchId !== id
    ) {
      await this.deferSameDispatch(id, owner, now)
      return
    }
    if (result.status === SubmissionStatus.SUBMISSION_STATUS_SENT) {
      if (result.retryable || result.attemptId) {
        await this.deferSameDispatch(id, owner, now)
        return
      }
      await this.db.invitationDelivery.updateMany({
        where: { invitationId: id, lockOwner: owner },
        data: { state: 'sent', lockOwner: null, lockUntil: null, updatedAt: now },
      })
      return
    }
    if (result.status === SubmissionStatus.SUBMISSION_STATUS_UNCONFIRMED) {
      if (result.retryable || result.attemptId) {
        await this.deferSameDispatch(id, owner, now)
        return
      }
      await this.db.invitationDelivery.updateMany({
        where: { invitationId: id, lockOwner: owner },
        data: {
          state: 'sending',
          retryAttemptId: null,
          nextAttemptAt: new Date(now.getTime() + this.intervals.deliveryUnconfirmedIntervalMs),
          lockOwner: null,
          lockUntil: null,
          updatedAt: now,
        },
      })
      return
    }
    if (
      result.status === SubmissionStatus.SUBMISSION_STATUS_NOT_SENT &&
      result.retryable &&
      result.attemptId &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(result.attemptId)
    ) {
      await this.db.invitationDelivery.updateMany({
        where: { invitationId: id, lockOwner: owner },
        data: {
          state: 'pending',
          retryAttemptId: result.attemptId,
          nextAttemptAt: new Date(now.getTime() + this.intervals.deliveryRetryIntervalMs),
          lockOwner: null,
          lockUntil: null,
          updatedAt: now,
        },
      })
      return
    }
    await this.db.invitationDelivery.updateMany({
      where: { invitationId: id, lockOwner: owner },
      data: { state: 'failed', lockOwner: null, lockUntil: null, updatedAt: now },
    })
  }

  private async deferSameDispatch(id: string, owner: string, now: Date): Promise<void> {
    await this.db.invitationDelivery.updateMany({
      where: { invitationId: id, lockOwner: owner },
      data: {
        state: 'sending',
        retryAttemptId: null,
        nextAttemptAt: new Date(now.getTime() + this.intervals.deliveryRetryIntervalMs),
        lockOwner: null,
        lockUntil: null,
        updatedAt: now,
      },
    })
  }
}
