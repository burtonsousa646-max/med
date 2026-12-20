import { randomUUID } from 'node:crypto'
import { createServer, type AddressInfo } from 'node:net'
import { ClientGrpcProxy } from '@nestjs/microservices'
import { status } from '@grpc/grpc-js'
import { readCampaignLauncherConfig } from '@platform/config'
import { PROTO_LOADER_OPTIONS, protoPath } from '@platform/contracts'
import type { CampaignLauncherServiceClient } from '@platform/contracts/campaign-launcher/v1/campaign_launcher'
import { firstValueFrom } from 'rxjs'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLauncherApp } from '../src'
import { PARTNERS } from '../src/application'
import { DraftError, type Actor } from '../src/domain'
import { GrpcPartners } from '../src/infrastructure/grpc'
import { LAUNCHER_DATABASE, type LauncherDatabase } from '../src/infrastructure/prisma'

/** Выбирает свободный локальный порт для реального транспорта Nest. */
async function availablePort() {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as AddressInfo).port
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve()
    })
  })
  return port
}

describe('004/T2 — команды кабинета по gRPC с PostgreSQL', () => {
  const author = randomUUID(),
    colleague = randomUUID(),
    manager = randomUUID(),
    other = randomUUID()
  const users = [author, colleague, manager, other]
  const org = randomUUID()
  const profiles = new Map<string, Actor>()
  let service: Awaited<ReturnType<typeof createLauncherApp>> | undefined
  let db: LauncherDatabase
  let proxy: ClientGrpcProxy | undefined
  let client: CampaignLauncherServiceClient
  const principal = (userId: string) => ({ userId, companyId: '' })
  const owner = (id: string) => ({ authenticated: principal(id) })
  const target = (draftId: string, userId: string = author) => ({ owner: owner(userId), draftId })
  const create = (userId: string = author, idempotencyKey = randomUUID(), title = 'Акция') =>
    firstValueFrom(
      client.createDraft({
        owner: owner(userId),
        idempotencyKey,
        proposal: { title, regionIds: [] },
        business: undefined,
        profile: { email: 'forged@example.test' },
      }),
    )
  const get = (id: string, userId: string = author) =>
    firstValueFrom(client.getDraft({ target: target(id, userId) }))
  const list = (userId: string, limit = 100, cursor?: string) =>
    firstValueFrom(client.listCampaigns({ actor: principal(userId), limit, cursor }))
  const save = (
    id: string,
    userId: string,
    revision: number,
    title: string,
    idempotencyKey = randomUUID(),
  ) =>
    firstValueFrom(
      client.saveDraft({
        target: target(id, userId),
        revision,
        idempotencyKey,
        business: undefined,
        proposal: { title, regionIds: [] },
      }),
    )
  const remove = (id: string, userId: string, revision: number, idempotencyKey = randomUUID()) =>
    firstValueFrom(client.deleteDraft({ target: target(id, userId), revision, idempotencyKey }))

  beforeAll(async () => {
    const url = process.env['TEST_CAMPAIGN_LAUNCHER_DATABASE_URL']
    if (!url || new URL(url).pathname !== '/campaign_launcher_service_test')
      throw new Error('Нужна тестовая база Launcher')
    const port = await availablePort()
    const config = readCampaignLauncherConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
      CAMPAIGN_LAUNCHER_DATABASE_URL: url,
      CAMPAIGN_LAUNCHER_GRPC_PORT: String(port),
    })
    service = await createLauncherApp({ ...config, http: { host: '127.0.0.1', port: 0 } })
    db = service.app.get<LauncherDatabase>(LAUNCHER_DATABASE)

    await service.listen()
    proxy = new ClientGrpcProxy({
      url: '127.0.0.1:' + String(port),
      package: 'platform.campaign_launcher.v1',
      protoPath: protoPath('campaign-launcher/v1/campaign_launcher.proto'),
      loader: { ...PROTO_LOADER_OPTIONS, includeDirs: [...PROTO_LOADER_OPTIONS.includeDirs] },
    })
    client = proxy.getService<CampaignLauncherServiceClient>('CampaignLauncherService')
  })
  beforeEach(() => {
    if (!service) throw new Error('Launcher не запущен')
    // Порт меняет членство между запросами. Реальный клиент Partners проверяется Pact.
    vi.spyOn(service.app.get<GrpcPartners>(PARTNERS), 'current').mockImplementation((id) => {
      const actor = profiles.get(id)
      if (!actor) return Promise.reject(new Error('Нет связи с Partners'))
      return Promise.resolve(actor)
    })
    for (const userId of users)
      profiles.set(userId, {
        userId,
        organizationId: userId === other ? randomUUID() : org,
        manager: userId === manager,
        permissions: [
          'my-campaigns.access',
          'campaigns.create',
          'campaigns.read',
          'campaigns.edit',
          'campaigns.delete',
        ],
        profile: {
          email: userId + '@example.test',
          inn: '1234567890',
          customerName: 'Организация',
        },
      })
  })
  afterEach(async () => {
    await db.campaign.deleteMany({ where: { authorId: { in: users } } })
    await db.commandReceipt.deleteMany({ where: { actorId: { in: users } } })
  })
  afterAll(async () => {
    proxy?.close()
    await service?.close()
  })

  it('R1.3, R1.5, R1.10, R2.7 — повтор создания личного черновика не дублирует запись', async () => {
    const actor = profiles.get(author)!
    delete actor.organizationId
    actor.profile = {}
    const key = randomUUID()
    const [a, b] = await Promise.all([create(author, key), create(author, key)])
    expect(a.draft!.id).toBe(b.draft!.id)
    expect(a.draft!.business?.email).toBeUndefined()
    expect(a.draft!.organizationId).toBeUndefined()
    await expect(create(author, key, 'Другое')).rejects.toMatchObject({ code: status.ABORTED })
    await create()
    expect((await list(author)).items).toHaveLength(2)
    await expect(get(a.draft!.id, colleague)).rejects.toMatchObject({ code: status.NOT_FOUND })
    expect((await list(colleague)).items).toEqual([])
  })

  it('R1.1, R1.2, R1.7, R3, R6 — заменяет данные и точки, оставляет первый снимок профиля', async () => {
    const id = (await create()).draft!.id
    profiles.get(author)!.profile.email = 'changed@example.test'
    const business = {
      inn: '',
      phone: '7',
      city: 'Москва',
      offerAccepted: false,
      locations: [
        { name: 'Б', address: '2', salesPointId: randomUUID() },
        { name: 'А', address: '1' },
      ],
    }
    const request = {
      target: target(id),
      business,
      revision: 1,
      idempotencyKey: randomUUID(),
      proposal: {
        title: 'Оферта',
        regionIds: ['a'],
        startsOn: '2026-12-01',
        discountPercent: 4294967295,
      },
    }
    await firstValueFrom(client.saveDraft(request))
    const draft = (await get(id)).draft!
    expect(draft.business).toMatchObject({
      ...business,
      inn: '1234567890',
      email: author + '@example.test',
    })
    expect(draft.proposal).toMatchObject(request.proposal)
    await expect(
      firstValueFrom(
        client.saveDraft({
          ...request,
          revision: 2,
          idempotencyKey: randomUUID(),
          business: { ...business, inn: '123' },
        }),
      ),
    ).rejects.toMatchObject({ code: status.FAILED_PRECONDITION })
    const saved = (await save(id, colleague, 2, 'Новое')).draft!
    expect(saved.business?.locations).toEqual([])
    expect(saved.business?.city).toBeUndefined()
    expect(saved.business?.email).toBe(author + '@example.test')
    expect(saved.authorId).toBe(author)
    expect((await db.campaign.findUniqueOrThrow({ where: { id } })).editorId).toBe(colleague)
  })

  it('R1.10, R1.11, R2.8 — точный повтор после правки коллеги возвращает текущую версию без записи', async () => {
    const createKey = randomUUID()
    const saveKey = randomUUID()
    const id = (await create(author, createKey)).draft!.id
    await save(id, author, 1, 'Первая правка', saveKey)
    const latest = await save(id, colleague, 2, 'Правка коллеги')
    expect(latest.draft).toMatchObject({
      id,
      revision: 3,
      authorId: author,
      proposal: { title: 'Правка коллеги' },
    })
    const before = await db.campaign.findUniqueOrThrow({ where: { id } })
    const repeatSave = () => save(id, author, 1, 'Первая правка', saveKey)
    expect(await create(author, createKey)).toEqual(latest)
    expect(await repeatSave()).toEqual(latest)
    expect(await db.campaign.findUniqueOrThrow({ where: { id } })).toEqual(before)
    expect(await db.commandReceipt.count({ where: { campaignId: id } })).toBe(3)
    expect((await list(author)).items).toHaveLength(1)
    delete profiles.get(author)!.organizationId
    await expect(repeatSave()).rejects.toMatchObject({ code: status.NOT_FOUND })
    await expect(create(author, createKey)).rejects.toMatchObject({ code: status.NOT_FOUND })
  })

  it('R1.11, R2.6 — конкурирующие записи одной ревизии и повтор победителя', async () => {
    const id = (await create()).draft!.id
    const key = randomUUID()
    const results = await Promise.allSettled([
      save(id, author, 1, 'А', key),
      save(id, colleague, 1, 'Б', key),
    ])
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { code: status.ABORTED },
    })
    const winner = results[0].status === 'fulfilled' ? author : colleague
    const title = winner === author ? 'А' : 'Б'
    expect((await save(id, winner, 1, title, key)).draft?.revision).toBe(2)
    await expect(save(id, winner, 1, 'В', key)).rejects.toMatchObject({ code: status.ABORTED })
    await db.campaign.update({ where: { id }, data: { status: 'pending' } })
    await expect(save(id, manager, 2, 'В')).rejects.toMatchObject({
      code: status.FAILED_PRECONDITION,
    })
    expect((await get(id, manager)).draft?.proposal?.title).toBe(title)
  })

  it('R2.1, R2.4, R2.8 — гость, бывший участник и сбой зависимости не дают доступа', async () => {
    const key = randomUUID()
    const id = (await create(author, key)).draft!.id
    await expect(
      firstValueFrom(client.getDraft({ target: { owner: { visitorId: author }, draftId: id } })),
    ).rejects.toMatchObject({ code: status.UNAUTHENTICATED })
    await expect(get(id, other)).rejects.toMatchObject({ code: status.NOT_FOUND })
    delete profiles.get(author)!.organizationId
    await expect(get(id)).rejects.toMatchObject({ code: status.NOT_FOUND })
    await expect(create(author, key)).rejects.toMatchObject({ code: status.NOT_FOUND })
    await expect(remove(id, author, 1)).rejects.toMatchObject({ code: status.NOT_FOUND })
    expect((await list(author)).items).toEqual([])
    profiles.delete(author)
    await expect(create()).rejects.toMatchObject({ code: status.UNAVAILABLE })
  })

  it('R2.4 — сверяет организацию, права и версию даже при прямом вызове', async () => {
    const id = (await create()).draft!.id
    await expect(
      firstValueFrom(
        client.getDraft({
          target: { draftId: id, owner: { authenticated: { userId: other, companyId: org } } },
        }),
      ),
    ).rejects.toMatchObject({ code: status.NOT_FOUND })
    const actor = profiles.get(author)!
    actor.permissions = actor.permissions.filter((permission) => permission !== 'campaigns.edit')
    await expect(save(id, author, 1, 'Недоступно')).rejects.toMatchObject({
      code: status.PERMISSION_DENIED,
    })
    await expect(firstValueFrom(client.deleteDraft({ target: target(id) }))).rejects.toMatchObject({
      code: status.INVALID_ARGUMENT,
    })
    await expect(remove(id, author, 2)).rejects.toMatchObject({ code: status.ABORTED })
    expect((await get(id)).draft?.revision).toBe(1)
  })

  it('R2.3, R2.8 — область до курсора, одинаковое время, удалённая граница', async () => {
    const ids = [(await create()).draft!.id, (await create(colleague)).draft!.id].sort().reverse()
    await db.campaign.updateMany({
      where: { organizationId: org },
      data: { updatedAt: new Date(0) },
    })
    await create(other)
    const page = await list(author, 1)
    expect(page.items.map((row) => row.id)).toEqual(ids.slice(0, 1))
    expect(page.nextCursor).toBeTruthy()
    await remove(ids[0]!, manager, 1)
    const last = await list(author, 1, page.nextCursor)
    expect(last.items.map((row) => row.id)).toEqual(ids.slice(1))
    expect(last.nextCursor).toBeUndefined()
    await expect(list(author, 101)).rejects.toMatchObject({ code: status.INVALID_ARGUMENT })
  })

  it('R1.6, R1.12 — удаление автором или менеджером с каскадом и квитанцией', async () => {
    for (const userId of [manager, author]) {
      const createKey = randomUUID()
      const id = (await create(author, createKey)).draft!.id
      await expect(remove(id, colleague, 1)).rejects.toMatchObject({
        code: status.PERMISSION_DENIED,
      })
      const key = randomUUID()
      await remove(id, userId, 1, key)
      await remove(id, userId, 1, key)
      await expect(create(author, createKey)).rejects.toMatchObject({ code: status.NOT_FOUND })
      expect(await db.businessSnapshot.count({ where: { campaignId: id } })).toBe(0)
      expect(await db.proposal.count({ where: { campaignId: id } })).toBe(0)
    }
  })

  describe('006/T5 — привязка личного черновика', () => {
    const inn = '123456789012'
    const bind = (id: string, key: string, value = inn, userId = author, revision = 1) =>
      firstValueFrom(
        client.bindOrganization({
          target: target(id, userId),
          revision,
          inn: value,
          idempotencyKey: key,
        }),
      )
    const resolve = vi.fn<GrpcPartners['resolveOrganization']>()
    const partners = () => service!.app.get<GrpcPartners>(PARTNERS)
    function join() {
      const actor = profiles.get(author)!
      actor.organizationId = org
      actor.profile.inn = inn
      return org
    }
    beforeEach(() => {
      const actor = profiles.get(author)!
      delete actor.organizationId
      actor.profile = {}
      resolve.mockReset().mockImplementation(() => Promise.resolve(join()))
      vi.spyOn(partners(), 'resolveOrganization').mockImplementation(resolve)
    })
    afterEach(() => {
      vi.spyOn(partners(), 'resolveOrganization').mockRestore()
    })

    it('сохраняет автора, защищает ИНН и проверяет членство даже при повторе', async () => {
      const id = (await create()).draft!.id
      const key = randomUUID()
      await expect(get(id, colleague)).rejects.toMatchObject({ code: status.NOT_FOUND })
      const bound = await bind(id, key)
      expect(bound.draft).toMatchObject({
        id,
        authorId: author,
        organizationId: org,
        revision: 2,
        business: { inn },
      })
      expect(await bind(id, key)).toEqual(bound)
      expect(resolve).toHaveBeenCalledTimes(1)
      await expect(bind(id, key, '1234567890')).rejects.toMatchObject({ code: status.ABORTED })
      expect((await list(colleague)).items.map((row) => row.id)).toContain(id)
      expect((await save(id, colleague, 2, 'Новое')).draft).toMatchObject({
        authorId: author,
        business: { inn },
      })
      delete profiles.get(author)!.organizationId
      await expect(bind(id, key)).rejects.toMatchObject({ code: status.NOT_FOUND })
      await expect(get(id)).rejects.toMatchObject({ code: status.NOT_FOUND })
    })

    it('отсекает чужой ID до Partners, неверный ИНН и устаревшую версию до регистрации', async () => {
      const id = (await create()).draft!.id
      const current = vi.spyOn(partners(), 'current').mockClear()
      await expect(bind(id, randomUUID(), inn, colleague)).rejects.toMatchObject({
        code: status.NOT_FOUND,
      })
      expect(current).not.toHaveBeenCalled()
      await expect(bind(id, randomUUID(), '123')).rejects.toMatchObject({
        code: status.INVALID_ARGUMENT,
      })
      await expect(bind(id, randomUUID(), inn, author, 2)).rejects.toMatchObject({
        code: status.ABORTED,
      })
      profiles.get(author)!.permissions = []
      await expect(bind(id, randomUUID())).rejects.toMatchObject({ code: status.PERMISSION_DENIED })
      expect(resolve).not.toHaveBeenCalled()
    })

    it('после потери ответа Partners использует действующее членство, не открывает запись раньше привязки', async () => {
      const id = (await create()).draft!.id
      const key = randomUUID()
      resolve.mockImplementationOnce(() => {
        join()
        return Promise.reject(new Error('Ответ потерян'))
      })
      await expect(bind(id, key)).rejects.toMatchObject({ code: status.UNAVAILABLE })
      await expect(get(id, colleague)).rejects.toMatchObject({ code: status.NOT_FOUND })
      await expect(bind(id, randomUUID(), '1234567890')).rejects.toMatchObject({
        code: status.ABORTED,
      })
      const [a, b] = await Promise.all([bind(id, key), bind(id, key)])
      expect(a).toEqual(b)
      expect(a.draft?.revision).toBe(2)
      expect(resolve).toHaveBeenCalledTimes(1)
      expect(await db.commandReceipt.count({ where: { campaignId: id, operation: 'bind' } })).toBe(
        1,
      )
    })

    it('занятый ИНН оставляет черновик личным и требует приглашения', async () => {
      const id = (await create()).draft!.id
      resolve.mockRejectedValueOnce(new DraftError('invitation_required'))
      await expect(bind(id, randomUUID())).rejects.toMatchObject({
        code: status.ALREADY_EXISTS,
        details: 'invitation_required',
      })
      expect((await get(id)).draft?.organizationId).toBeUndefined()
      await expect(get(id, colleague)).rejects.toMatchObject({ code: status.NOT_FOUND })
    })

    it('не затирает запись другой вкладки между двумя транзакциями', async () => {
      const id = (await create()).draft!.id
      resolve.mockImplementationOnce(async () => {
        await save(id, author, 1, 'Другая вкладка')
        return join()
      })
      await expect(bind(id, randomUUID())).rejects.toMatchObject({ code: status.ABORTED })
      const draft = (await get(id)).draft!
      expect(draft.organizationId).toBeUndefined()
      expect(draft.proposal?.title).toBe('Другая вкладка')
      expect((await bind(id, randomUUID(), inn, author, 2)).draft?.organizationId).toBe(org)
    })
  })
})
