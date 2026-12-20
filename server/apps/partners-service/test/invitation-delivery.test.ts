import { randomUUID } from 'node:crypto'
import {
  NotificationChannel,
  SubmissionStatus,
  type SendNotificationResponse,
} from '@platform/contracts/notifications/v1/notifications'
import { readPartnersConfig } from '@platform/config'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { InvitationDeliveryWorker } from '../src/application/invitation-delivery.ts'
import { createDatabase, type PartnersDatabase } from '../src/infrastructure/prisma/database.ts'
import { PrismaInvitations } from '../src/infrastructure/prisma/invitations.ts'

const intervals = {
  deliveryPollIntervalMs: 1000,
  deliveryRetryIntervalMs: 5000,
  deliveryUnconfirmedIntervalMs: 10_000,
}

const response = (
  dispatchId: string,
  status: SubmissionStatus,
  retryable = false,
  attemptId?: string,
): SendNotificationResponse => ({
  dispatchId,
  results: [
    {
      channel: NotificationChannel.NOTIFICATION_CHANNEL_EMAIL,
      status,
      retryable,
      ...(attemptId ? { attemptId } : {}),
    },
  ],
})

describe('Доставка приглашений через PostgreSQL', () => {
  let db: PartnersDatabase

  beforeAll(async () => {
    const config = readPartnersConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
      PARTNERS_DATABASE_URL: process.env['TEST_PARTNERS_DATABASE_URL'],
    })
    db = createDatabase(config)
    await db.$connect()
  })

  afterAll(async () => {
    await db.$disconnect()
  })

  beforeEach(async () => {
    // В тестовой БД могут остаться задания от предыдущего запуска этого файла или profile.test.
    await db.invitationDelivery.deleteMany()
  })

  async function invitationFixture() {
    const creatorId = randomUUID()
    const registrationId = randomUUID()
    const organizationId = randomUUID()
    const email = `${randomUUID()}@example.test`
    await db.userProfile.create({
      data: { id: creatorId, registrationId, registrationEmail: email },
    })
    await db.organization.create({
      data: {
        id: organizationId,
        inn: BigInt(`0x${randomUUID().replaceAll('-', '')}`)
          .toString()
          .padStart(12, '0')
          .slice(-12),
        firstRepresentativeId: creatorId,
      },
    })
    await db.userProfile.update({
      where: { id: creatorId },
      data: { organizationId },
    })
    return { creatorId, email, organizationId }
  }

  it('R4.8 — не передаёт в Notifications ссылку без роли', async () => {
    const fixture = await invitationFixture()
    const id = randomUUID()
    try {
      await new PrismaInvitations(db).create(fixture.creatorId, 'old@example.test', id)
      let calls = 0
      const worker = new InvitationDeliveryWorker(
        db,
        {
          send() {
            calls++
            return response(id, SubmissionStatus.SUBMISSION_STATUS_SENT)
          },
        },
        intervals,
      )
      await worker.runOnce()
      expect(calls).toBe(0)
    } finally {
      await db.invitation.deleteMany({ where: { id } })
      await db.userProfile.update({
        where: { id: fixture.creatorId },
        data: { organizationId: null },
      })
      await db.organization.delete({ where: { id: fixture.organizationId } })
      await db.userProfile.delete({ where: { id: fixture.creatorId } })
    }
  })

  it('R4.2, R4.6: сохраняет задание атомарно и не отправляет заменённое приглашение', async () => {
    const fixture = await invitationFixture()
    const firstId = randomUUID()
    const secondId = randomUUID()
    const repository = new PrismaInvitations(db, () => new Date(), 'https://partners.example.test')
    const first = await repository.create(
      fixture.creatorId,
      'colleague@example.test',
      firstId,
      'partner-employee',
    )
    const stored = await db.invitationDelivery.findUniqueOrThrow({
      where: { invitationId: firstId },
    })

    expect(stored).toMatchObject({
      invitationId: firstId,
      recipientEmail: 'colleague@example.test',
      link: `https://partners.example.test/app/invitations/${firstId}`,
      templateVersion: 1,
      state: 'pending',
    })
    expect(stored.expiresAt).toEqual(first.expiresAt)

    const replay = await new PrismaInvitations(
      db,
      undefined,
      'https://changed.example.test',
    ).create(fixture.creatorId, 'colleague@example.test', firstId, 'partner-employee')
    expect(replay).toEqual(first)
    expect(
      (await db.invitationDelivery.findUniqueOrThrow({ where: { invitationId: firstId } })).link,
    ).toBe(stored.link)

    await repository.create(
      fixture.creatorId,
      'colleague@example.test',
      secondId,
      'partner-employee',
    )
    expect((await db.invitation.findUniqueOrThrow({ where: { id: firstId } })).state).toBe(
      'replaced',
    )

    const sentIds: string[] = []
    const worker = new InvitationDeliveryWorker(
      db,
      {
        async send(id, email, text, expiresAt) {
          sentIds.push(id)
          expect(email).toBe('colleague@example.test')
          expect(text).toBe(
            `Вас пригласили присоединиться к организации. Перейдите по ссылке: https://partners.example.test/app/invitations/${secondId}`,
          )
          expect(expiresAt).toEqual(
            (await db.invitation.findUniqueOrThrow({ where: { id: secondId } })).expiresAt,
          )
          return response(id, SubmissionStatus.SUBMISSION_STATUS_SENT)
        },
      },
      intervals,
    )
    await worker.runOnce()
    expect(sentIds).toEqual([secondId])
    expect(
      (await db.invitationDelivery.findUniqueOrThrow({ where: { invitationId: secondId } })).state,
    ).toBe('sent')
  })

  it('R4.2: передаёт UUID попытки только после разрешённого временного отказа', async () => {
    const fixture = await invitationFixture()
    const invitationId = randomUUID()
    const repository = new PrismaInvitations(db, undefined, 'https://partners.example.test')
    await repository.create(
      fixture.creatorId,
      'colleague@example.test',
      invitationId,
      'partner-employee',
    )
    const retryAttemptId = randomUUID()
    const retryIds: Array<string | undefined> = []
    const worker = new InvitationDeliveryWorker(
      db,
      {
        send(id, _email, _text, _expiresAt, retryAttemptIdArg) {
          retryIds.push(retryAttemptIdArg)
          return retryAttemptIdArg
            ? response(id, SubmissionStatus.SUBMISSION_STATUS_SENT)
            : response(id, SubmissionStatus.SUBMISSION_STATUS_NOT_SENT, true, retryAttemptId)
        },
      },
      intervals,
    )

    await worker.runOnce()
    let saved = await db.invitationDelivery.findUniqueOrThrow({ where: { invitationId } })
    expect(saved).toMatchObject({ state: 'pending', retryAttemptId })
    expect(retryIds).toEqual([undefined])

    await db.invitationDelivery.update({
      where: { invitationId },
      data: { nextAttemptAt: new Date(0) },
    })
    await worker.runOnce()
    saved = await db.invitationDelivery.findUniqueOrThrow({ where: { invitationId } })
    expect(retryIds).toEqual([undefined, retryAttemptId])
    expect(saved.state).toBe('sent')
  })

  it('R4.2: при UNCONFIRMED опрашивает исходное поручение без UUID повтора', async () => {
    const fixture = await invitationFixture()
    const invitationId = randomUUID()
    await new PrismaInvitations(db).create(
      fixture.creatorId,
      'colleague@example.test',
      invitationId,
      'partner-employee',
    )
    let retryId: string | undefined
    const worker = new InvitationDeliveryWorker(
      db,
      {
        send(id, _email, _text, _expiresAt, retryAttemptId) {
          retryId = retryAttemptId
          return response(id, SubmissionStatus.SUBMISSION_STATUS_UNCONFIRMED)
        },
      },
      intervals,
    )

    await worker.runOnce()
    const saved = await db.invitationDelivery.findUniqueOrThrow({ where: { invitationId } })
    expect(saved.state).toBe('sending')
    expect(saved.retryAttemptId).toBeNull()
    expect(retryId).toBeUndefined()
  })

  it('не повторяет NOT_SENT без подтверждённого UUID попытки', async () => {
    const fixture = await invitationFixture()
    const invitationId = randomUUID()
    await new PrismaInvitations(db).create(
      fixture.creatorId,
      'colleague@example.test',
      invitationId,
      'partner-employee',
    )
    const worker = new InvitationDeliveryWorker(
      db,
      {
        send(id) {
          return response(id, SubmissionStatus.SUBMISSION_STATUS_NOT_SENT, true)
        },
      },
      intervals,
    )

    await worker.runOnce()
    const saved = await db.invitationDelivery.findUniqueOrThrow({ where: { invitationId } })
    expect(saved.state).toBe('failed')
    expect(saved.retryAttemptId).toBeNull()
  })

  it('R4.7: не вызывает Notifications для отозванного приглашения', async () => {
    const fixture = await invitationFixture()
    const invitationId = randomUUID()
    const repository = new PrismaInvitations(db)
    await repository.create(
      fixture.creatorId,
      'colleague@example.test',
      invitationId,
      'partner-employee',
    )
    await repository.revoke(fixture.creatorId, invitationId)
    let calls = 0
    const worker = new InvitationDeliveryWorker(
      db,
      {
        send() {
          calls += 1
          return response(invitationId, SubmissionStatus.SUBMISSION_STATUS_SENT)
        },
      },
      intervals,
    )

    await worker.runOnce()
    expect(calls).toBe(0)
  })

  it('не вызывает Notifications для принятого или истёкшего приглашения', async () => {
    const fixture = await invitationFixture()
    const acceptedId = randomUUID()
    const expiredId = randomUUID()
    const repository = new PrismaInvitations(db)
    await repository.create(
      fixture.creatorId,
      'accepted@example.test',
      acceptedId,
      'partner-employee',
    )
    const recipientId = randomUUID()
    await db.userProfile.create({
      data: {
        id: recipientId,
        registrationId: randomUUID(),
        registrationEmail: 'accepted@example.test',
      },
    })
    await repository.accept(recipientId, 'accepted@example.test', acceptedId)

    await repository.create(
      fixture.creatorId,
      'expired@example.test',
      expiredId,
      'partner-employee',
    )
    const expiredAt = new Date(Date.now() - 1000)
    await db.invitation.update({ where: { id: expiredId }, data: { expiresAt: expiredAt } })
    await db.invitationDelivery.update({
      where: { invitationId: expiredId },
      data: { expiresAt: expiredAt },
    })

    let calls = 0
    const worker = new InvitationDeliveryWorker(
      db,
      {
        send() {
          calls += 1
          return response(acceptedId, SubmissionStatus.SUBMISSION_STATUS_SENT)
        },
      },
      intervals,
    )
    await worker.runOnce()
    expect(calls).toBe(0)
  })

  it('восстанавливает потерянный ответ с исходным UUID, адресом, текстом и сроком', async () => {
    const fixture = await invitationFixture()
    const invitationId = randomUUID()
    const origin = 'https://partners.example.test'
    await new PrismaInvitations(db, undefined, origin).create(
      fixture.creatorId,
      'colleague@example.test',
      invitationId,
      'partner-employee',
    )
    const firstCalls: unknown[][] = []
    const firstWorker = new InvitationDeliveryWorker(
      db,
      {
        send(...args) {
          firstCalls.push(args)
          throw new Error('тайм-аут после отправки запроса')
        },
      },
      intervals,
    )
    await firstWorker.runOnce()
    const afterTimeout = await db.invitationDelivery.findUniqueOrThrow({ where: { invitationId } })
    expect(afterTimeout.state).toBe('sending')

    await new PrismaInvitations(db, undefined, 'https://changed.example.test').create(
      fixture.creatorId,
      'colleague@example.test',
      invitationId,
      'partner-employee',
    )
    await db.invitationDelivery.update({
      where: { invitationId },
      data: { nextAttemptAt: new Date(0) },
    })
    const recoveryCalls: unknown[][] = []
    const recoveryWorker = new InvitationDeliveryWorker(
      db,
      {
        send(...args) {
          recoveryCalls.push(args)
          return response(invitationId, SubmissionStatus.SUBMISSION_STATUS_SENT)
        },
      },
      intervals,
    )
    await recoveryWorker.runOnce()

    expect(firstCalls).toHaveLength(1)
    expect(recoveryCalls).toEqual(firstCalls)
    expect(recoveryCalls[0]).toEqual([
      invitationId,
      'colleague@example.test',
      `Вас пригласили присоединиться к организации. Перейдите по ссылке: ${origin}/app/invitations/${invitationId}`,
      afterTimeout.expiresAt,
      undefined,
    ])
  })

  it('два обработчика резервируют одно задание только один раз', async () => {
    const fixture = await invitationFixture()
    const invitationId = randomUUID()
    await new PrismaInvitations(db).create(
      fixture.creatorId,
      'colleague@example.test',
      invitationId,
      'partner-employee',
    )
    let calls = 0
    let release!: () => void
    let signalStarted!: () => void
    const started = new Promise<void>((resolve) => {
      signalStarted = resolve
    })
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const worker = new InvitationDeliveryWorker(
      db,
      {
        async send(id) {
          calls += 1
          signalStarted()
          await gate
          return response(id, SubmissionStatus.SUBMISSION_STATUS_SENT)
        },
      },
      intervals,
    )

    const first = worker.runOnce()
    await started
    await worker.runOnce()
    release()
    await first
    expect(calls).toBe(1)
  })
})
