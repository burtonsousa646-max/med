import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { createDatabase, recordCommand } from '../src/infrastructure/prisma'

const url = process.env['TEST_CAMPAIGN_LAUNCHER_DATABASE_URL']
if (!url || new URL(url).pathname !== '/campaign_launcher_service_test') {
  throw new Error(
    'Требуется TEST_CAMPAIGN_LAUNCHER_DATABASE_URL для базы campaign_launcher_service_test',
  )
}
const db = createDatabase(url, 5000)
const authorId = randomUUID()

afterEach(async () => {
  await db.campaign.deleteMany({ where: { authorId } })
  await db.commandReceipt.deleteMany({ where: { actorId: authorId } })
})

afterAll(async () => {
  await db.$disconnect()
})

/** Первая запись с неполным предложением, пока нет организации, ИНН и телефона. */
function createDraft(key: string) {
  const campaignId = randomUUID()
  const identity = {
    actorId: authorId,
    operation: 'CreateDraft',
    key,
    campaignId,
    requestHash: 'draft-title',
  }
  return recordCommand(db, identity, async (tx) => {
    const draft = await tx.campaign.create({
      data: {
        id: campaignId,
        authorId,
        editorId: authorId,
        proposal: { create: { title: 'Скидка' } },
      },
    })
    return draft.revision
  })
}

describe('Хранение версий комплекта', () => {
  it('R1.3, R1.5, R6.1 сохраняет два независимых черновика до привязки', async () => {
    const first = await createDraft(randomUUID())
    const second = await createDraft(randomUUID())
    expect(first.campaignId).not.toBe(second.campaignId)
    const drafts = await db.campaign.findMany({
      where: { authorId },
      include: { proposal: true },
      take: 3,
    })
    expect(drafts).toHaveLength(2)
    for (const draft of drafts) {
      expect(draft).toMatchObject({
        status: 'draft',
        organizationId: null,
        revision: 1,
        proposal: { title: 'Скидка' },
      })
    }
  })

  it('R1.10 при гонке по ключу откатывает второй комплект целиком', async () => {
    const key = randomUUID()
    const results = await Promise.allSettled([createDraft(key), createDraft(key)])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.find((result) => result.status === 'rejected')?.reason).toMatchObject({
      code: 'P2002',
    })
    const receipt = await db.commandReceipt.findUniqueOrThrow({
      where: { actorId_operation_key: { actorId: authorId, operation: 'CreateDraft', key } },
    })
    expect(await db.campaign.count({ where: { authorId } })).toBe(1)
    expect(
      await db.proposal.findUnique({ where: { campaignId: receipt.campaignId } }),
    ).toMatchObject({ title: 'Скидка' })
  })

  it('R1.11 только одна запись с ожидаемой ревизией меняет предложение', async () => {
    const { campaignId: id } = await createDraft(randomUUID())

    /** Обновление дочерней записи допускается только при совпадении ревизии родителя. */
    function edit(title: string) {
      return db.campaign.update({
        where: { id, revision: 1 },
        data: {
          revision: { increment: 1 },
          contentRevision: { increment: 1 },
          proposal: { update: { title } },
        },
        include: { proposal: true },
      })
    }
    const results = await Promise.allSettled([edit('Первое'), edit('Второе')])
    expect(results.find((result) => result.status === 'rejected')?.reason).toMatchObject({
      code: 'P2025',
    })
    const winner = results.find((result) => result.status === 'fulfilled')
    expect(winner?.value.revision).toBe(2)
    expect(await db.campaign.findUnique({ where: { id }, include: { proposal: true } })).toEqual(
      winner?.value,
    )
  })

  it('R6.3 отклоняет привязку одного оффера к разным кампаниям', async () => {
    const first = await createDraft(randomUUID())
    const second = await createDraft(randomUUID())
    const offerId = randomUUID()
    await db.proposal.update({ where: { campaignId: first.campaignId }, data: { offerId } })
    await expect(
      db.proposal.update({ where: { campaignId: second.campaignId }, data: { offerId } }),
    ).rejects.toMatchObject({ code: 'P2002' })
  })

  it('R1.1, R1.2, R1.7 хранит снимок и порядок точек, допускает очистку ручных полей', async () => {
    const { campaignId: id } = await createDraft(randomUUID())
    const snapshot = {
      inn: '1234567890',
      phone: '+70000000000',
      email: 'partner@example.test',
      offerAccepted: false,
      businessName: 'Магазин',
      industry: 'Торговля',
      city: 'Город',
      website: 'https://example.test',
    }
    const locations = [
      { position: 0, name: 'Север', address: 'Улица, 1', salesPointId: randomUUID() },
      { position: 1, name: 'Юг', address: 'Улица, 2', salesPointId: null },
    ]
    await db.campaign.update({
      where: { id },
      data: {
        snapshot: { create: { ...snapshot, lockedFields: ['email'] } },
        locations: { create: locations },
        revision: 2,
        contentRevision: 2,
      },
    })
    const saved = await db.campaign.findUniqueOrThrow({
      where: { id },
      include: { snapshot: true, locations: { orderBy: { position: 'asc' } } },
    })
    expect(saved.snapshot).toMatchObject({ ...snapshot, lockedFields: ['email'] })
    expect(saved.locations).toMatchObject(locations)
    const cleared = await db.campaign.update({
      where: { id, revision: 2 },
      data: {
        snapshot: { update: { website: null } },
        locations: { deleteMany: { position: 0 } },
        revision: 3,
        contentRevision: 3,
      },
      include: { snapshot: true, locations: true },
    })
    expect(cleared.snapshot).toMatchObject({ website: null, email: snapshot.email })
    expect(cleared.locations).toMatchObject([locations[1]])
  })

  it('R1.6 удаляет локальные данные, сохраняя другой снимок профиля и ключ повтора', async () => {
    const profile = { email: 'partner@example.test' }
    const { campaignId: id, key } = await createDraft(randomUUID())
    const other = await createDraft(randomUUID())
    const otherSnapshot = await db.businessSnapshot.create({
      data: { campaignId: other.campaignId, ...profile, lockedFields: ['email'] },
    })
    await db.campaign.update({
      where: { id },
      data: {
        snapshot: { create: { ...profile, lockedFields: ['email'] } },
        locations: { create: { position: 0, salesPointId: randomUUID() } },
        revision: 2,
        contentRevision: 2,
      },
    })
    await db.campaign.delete({ where: { id, revision: 2 } })
    const counts = await Promise.all([
      db.businessSnapshot.count({ where: { campaignId: id } }),
      db.proposal.count({ where: { campaignId: id } }),
      db.campaignLocation.count({ where: { campaignId: id } }),
    ])
    expect(counts).toEqual([0, 0, 0])
    expect(
      await db.businessSnapshot.findUnique({ where: { campaignId: other.campaignId } }),
    ).toEqual(otherSnapshot)
    await expect(createDraft(key)).rejects.toMatchObject({ code: 'P2002' })
    expect(
      await db.campaign.findMany({ where: { authorId }, select: { id: true }, take: 2 }),
    ).toEqual([{ id: other.campaignId }])
  })

  it('откатывает результат команды с недопустимой версией', async () => {
    const campaignId = randomUUID()
    const identity = {
      actorId: authorId,
      operation: 'CreateDraft',
      campaignId,
      key: randomUUID(),
      requestHash: 'invalid',
    }
    await expect(
      recordCommand(db, identity, async (tx) => {
        await tx.campaign.create({ data: { id: campaignId, authorId, editorId: authorId } })
        return 0
      }),
    ).rejects.toThrow(/positive_result_revision/)
    expect(await db.campaign.findUnique({ where: { id: campaignId } })).toBeNull()
    expect(await db.commandReceipt.count({ where: { actorId: authorId } })).toBe(0)
  })

  it('связывает решение с содержимым независимо от ревизии статуса', async () => {
    const { campaignId: id } = await createDraft(randomUUID())
    await db.campaign.update({
      where: { id },
      data: { status: 'pending', revision: 2, organizationId: randomUUID() },
    })
    const approved = await db.campaign.update({
      where: { id, revision: 2 },
      data: {
        status: 'approved',
        revision: 3,
        approvedRevision: 1,
        decisions: {
          create: { id: randomUUID(), action: 'approve', actorId: authorId, contentRevision: 1 },
        },
      },
      include: { decisions: true },
    })
    expect(approved).toMatchObject({
      revision: 3,
      contentRevision: 1,
      approvedRevision: 1,
      decisions: [{ action: 'approve', actorId: authorId, contentRevision: 1 }],
    })
  })
})
