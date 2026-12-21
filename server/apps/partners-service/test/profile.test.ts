import { randomInt, randomUUID } from 'node:crypto'
import { createServer, type AddressInfo } from 'node:net'
import { status } from '@grpc/grpc-js'
import { ClientGrpcProxy } from '@nestjs/microservices'
import { protoPath, PROTO_LOADER_OPTIONS } from '@platform/contracts'
import type { PartnersServiceClient } from '@platform/contracts/partners/v1/partners'
import { readPartnersConfig } from '@platform/config'
import { firstValueFrom } from 'rxjs'
import { afterAll, beforeAll, describe, it, expect, onTestFinished, vi } from 'vitest'
import {
  PrismaInvitations,
  PrismaProfileRepository,
  PARTNERS_DATABASE,
  type PartnersDatabase,
} from '../src/infrastructure/prisma'
import { createPartnersApp } from '../src/app.ts'

/** Выбирает свободный порт для настоящего клиента gRPC. */
async function availablePort() {
  const server = createServer()
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address() as AddressInfo
  await new Promise<void>((resolve, reject) =>
    server.close((error) => {
      if (error) reject(error)
      else resolve()
    }),
  )
  return address.port
}

describe('Профиль пользователя через gRPC', () => {
  let service: Awaited<ReturnType<typeof createPartnersApp>>
  let client: ClientGrpcProxy
  let partners: PartnersServiceClient
  let db: PartnersDatabase
  beforeAll(async () => {
    const grpc = { host: '127.0.0.1', port: await availablePort() }
    const config = readPartnersConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
      PARTNERS_DATABASE_URL: process.env['TEST_PARTNERS_DATABASE_URL'],
    })
    service = await createPartnersApp({
      ...config,
      http: { host: '127.0.0.1', port: 0 },
      grpc,
    })
    client = new ClientGrpcProxy({
      url: grpc.host + ':' + String(grpc.port),
      package: 'platform.partners.v1',
      protoPath: protoPath('partners/v1/partners.proto'),
      loader: { ...PROTO_LOADER_OPTIONS, includeDirs: [...PROTO_LOADER_OPTIONS.includeDirs] },
    })
    await service.listen()
    const url = await service.app.getUrl()
    await vi.waitFor(async () => {
      expect((await fetch(url + '/health/ready')).status).toBe(200)
    })
    partners = client.getService<PartnersServiceClient>('PartnersService')
    db = service.app.get<PartnersDatabase>(PARTNERS_DATABASE)
  })
  afterAll(async () => {
    client.close()
    await service.close()
  })

  it('выдерживает одновременную регистрацию, сохраняет контакты и различает ошибки контракта', async () => {
    const registrationId = randomUUID()
    const request = { registrationId, verifiedEmail: 'Person@Example.test' }
    const register = () => firstValueFrom(partners.ensureUserProfile(request))
    const registrations = await Promise.all(Array.from({ length: 6 }, register))
    const { userId } = registrations[0]!
    expect(new Set(registrations.map((result) => result.userId))).toEqual(new Set([userId]))
    const read = () => firstValueFrom(partners.getUserProfile({ userId }))
    const initial = await read()
    expect(initial.profile).toMatchObject({
      userId,
      contactEmail: 'person@example.test',
      canInvite: false,
    })
    expect(initial.profile?.organization ?? null).toBeNull()

    // Изменяем только контакт в фикстуре: повтор Auth сравнивает исходный адрес регистрации.
    await db.userProfile.update({
      where: { id: userId },
      data: { contactEmail: 'new@example.test' },
    })
    expect(await register()).toEqual({ userId })
    expect((await read()).profile?.contactEmail).toBe('new@example.test')
    await expect(
      firstValueFrom(
        partners.ensureUserProfile({ ...request, verifiedEmail: 'other@example.test' }),
      ),
    ).rejects.toMatchObject({ code: status.ABORTED })
    await expect(
      firstValueFrom(partners.ensureUserProfile({ ...request, registrationId: 'bad' })),
    ).rejects.toMatchObject({ code: status.INVALID_ARGUMENT })
    await expect(
      firstValueFrom(partners.getUserProfile({ userId: randomUUID() })),
    ).rejects.toMatchObject({ code: status.NOT_FOUND })
  })

  async function newUser() {
    const registrationId = randomUUID()
    const result = await firstValueFrom(
      partners.ensureUserProfile({
        registrationId,
        verifiedEmail: registrationId + '@example.test',
      }),
    )
    return result.userId
  }

  const personalPermissions = [
    'campaigns.create',
    'campaigns.delete',
    'campaigns.edit',
    'campaigns.read',
    'my-campaigns.access',
    'organization.access',
  ]
  const beforeMembership = [...personalPermissions, 'organization.register'].sort()

  it('006 R1.1, 010 R5.1 и R5.2 — назначает роль новому пользователю и не меняет её при повторе регистрации', async () => {
    const registrationId = randomUUID()
    const request = { registrationId, verifiedEmail: registrationId + '@example.test' }
    const { userId } = await firstValueFrom(partners.ensureUserProfile(request))
    const read = () => firstValueFrom(partners.getUserAccess({ userId }))

    try {
      expect(await read()).toEqual({ roleCode: 'partner-manager', permissions: beforeMembership })
      await db.userProfile.update({ where: { id: userId }, data: { roleCode: 'partner-employee' } })
      expect(await firstValueFrom(partners.ensureUserProfile(request))).toEqual({ userId })
      expect(await read()).toEqual({ roleCode: 'partner-employee', permissions: beforeMembership })
      await expect(
        firstValueFrom(partners.getUserAccess({ userId, organizationId: randomUUID() })),
      ).rejects.toMatchObject({ code: status.NOT_FOUND })
    } finally {
      await db.userProfile.delete({ where: { id: userId } })
    }
  })

  it('R4.1, R4.6, R4.7, R5.3 — учитывает членство и первого представителя при каждом запросе', async () => {
    const owner = await newUser()
    const colleague = await newUser()
    try {
      const { organization } = await resolve(owner, freeInn())
      const organizationId = organization!.organizationId
      const memberPermissions = [...personalPermissions, 'campaigns.submit'].sort()
      const managerPermissions = [
        'organization.points.manage',
        ...memberPermissions,
        'campaigns.approve',
        'campaigns.launch',
      ].sort()
      const founderPermissions = [...managerPermissions, 'organization.invite'].sort()
      const current = (userId: string) =>
        firstValueFrom(partners.getUserAccess({ userId, organizationId }))

      expect(await current(owner)).toEqual({
        roleCode: 'partner-manager',
        permissions: founderPermissions,
      })
      await expect(current(colleague)).rejects.toMatchObject({ code: status.NOT_FOUND })
      await db.userProfile.update({
        where: { id: colleague },
        data: { organizationId, roleCode: 'partner-employee' },
      })
      expect(await current(colleague)).toEqual({
        roleCode: 'partner-employee',
        permissions: memberPermissions,
      })
      await db.userProfile.update({
        where: { id: colleague },
        data: { roleCode: 'partner-manager' },
      })
      expect(await current(colleague)).toEqual({
        roleCode: 'partner-manager',
        permissions: managerPermissions,
      })

      await db.userProfile.update({ where: { id: owner }, data: { organizationId: null } })
      await expect(current(owner)).rejects.toMatchObject({ code: status.NOT_FOUND })
      expect(await firstValueFrom(partners.getUserAccess({ userId: owner }))).toEqual({
        roleCode: 'partner-manager',
        permissions: beforeMembership,
      })
    } finally {
      await removeFixture([owner, colleague])
    }
  })

  it('R4.8–R4.11 — оплату, распределение и управление сотрудниками получает только менеджер платформы', async () => {
    const userId = await newUser()
    const common = [
      'staff-tasks.access',
      'staff-campaigns.access',
      'staff.signature',
      'staff.reuse',
      'staff.moderate',
      'staff.erid',
    ].sort()
    try {
      for (const roleCode of ['platform-manager-employee', 'platform-branch-employee']) {
        await db.userProfile.update({ where: { id: userId }, data: { roleCode } })
        const permissions =
          roleCode === 'platform-branch-employee'
            ? common
            : [
                ...common,
                'staff.payment',
                'staff.assign',
                'staff-team.access',
                'staff.manage',
              ].sort()
        expect(await firstValueFrom(partners.getUserAccess({ userId }))).toEqual({
          roleCode,
          permissions,
        })
      }
    } finally {
      await removeFixture([userId])
    }
  })

  it('R4.3 — каждое действие связано со своим разделом', async () => {
    const sections = {
      'my-campaigns.access': [
        'campaigns.read',
        'campaigns.create',
        'campaigns.edit',
        'campaigns.delete',
        'campaigns.submit',
        'campaigns.approve',
        'campaigns.launch',
      ],
      'organization.access': [
        'organization.register',
        'organization.invite',
        'organization.points.manage',
      ],
      'staff-campaigns.access': [
        'staff.signature',
        'staff.reuse',
        'staff.moderate',
        'staff.erid',
        'staff.payment',
        'staff.assign',
      ],
      'staff-team.access': ['staff.manage'],
    }
    const expected = Object.entries(sections).flatMap(([sectionCode, codes]) =>
      codes.map((code) => ({ code, sectionCode, kind: 'action' })),
    )
    const actions = await db.accessPermission.findMany({
      where: { code: { in: expected.map(({ code }) => code) } },
      take: expected.length,
    })
    expect(actions).toHaveLength(expected.length)
    expect(actions).toEqual(expect.arrayContaining(expected))
  })

  it('R4.3, R4.5, R5.4 — проверяет раздел и действие независимо без повторного входа', async () => {
    const userId = await newUser()
    const roleCode = randomUUID()
    const section = 'section-' + roleCode
    const action = 'action-' + roleCode
    const read = () => firstValueFrom(partners.getUserAccess({ userId }))

    try {
      await db.$transaction([
        db.accessRole.create({ data: { code: roleCode, title: 'Временная роль' } }),
        db.accessPermission.create({ data: { code: section, kind: 'section' } }),
        db.accessPermission.create({
          data: { code: action, kind: 'action', sectionCode: section },
        }),
        db.userProfile.update({ where: { id: userId }, data: { roleCode } }),
        db.accessRolePermission.create({ data: { roleCode, permissionCode: action } }),
      ])
      expect(await read()).toEqual({ roleCode, permissions: [] })
      await db.accessRolePermission.create({ data: { roleCode, permissionCode: section } })
      expect(await read()).toEqual({ roleCode, permissions: [action, section] })
      await db.accessRolePermission.delete({
        where: { roleCode_permissionCode: { roleCode, permissionCode: action } },
      })
      expect(await read()).toEqual({ roleCode, permissions: [section] })
      await db.accessRolePermission.delete({
        where: { roleCode_permissionCode: { roleCode, permissionCode: section } },
      })
      expect(await read()).toEqual({ roleCode, permissions: [] })

      await expect(
        firstValueFrom(partners.getUserAccess({ userId: randomUUID() })),
      ).rejects.toMatchObject({ code: status.NOT_FOUND })
      await expect(firstValueFrom(partners.getUserAccess({ userId: 'bad' }))).rejects.toMatchObject(
        {
          code: status.INVALID_ARGUMENT,
        },
      )
    } finally {
      await db.userProfile.delete({ where: { id: userId } })
      await db.accessRole.deleteMany({ where: { code: roleCode } })
      await db.accessPermission.deleteMany({ where: { code: action } })
      await db.accessPermission.deleteMany({ where: { code: section } })
    }
  })

  function resolve(userId: string, inn: string, customerName?: string) {
    return firstValueFrom(partners.resolveCampaignOrganization({ userId, inn, customerName }))
  }

  function representative(userId: string, organizationId: string) {
    return firstValueFrom(partners.getRepresentative({ userId, organizationId }))
  }

  function freeInn() {
    return String(randomInt(1_000_000_000, 10_000_000_000))
  }

  /** Читает назначение через тот же RPC, что и кабинет после привязки. */
  async function access(userId: string, organizationId?: string) {
    return (await firstValueFrom(partners.getUserAccess({ userId, organizationId }))).roleCode
  }

  /** Освобождает обе стороны связи профиля и созданной тестом организации. */
  async function removeFixture(users: string[]) {
    await db.$transaction([
      db.userProfile.updateMany({ where: { id: { in: users } }, data: { organizationId: null } }),
      db.organization.deleteMany({ where: { firstRepresentativeId: { in: users } } }),
      db.userProfile.deleteMany({ where: { id: { in: users } } }),
    ])
  }

  it.each(['partner-employee', 'partner-manager'])(
    'R2.1, R2.3 — первый представитель с исходной ролью %s и повтор после потери ответа',
    async (roleCode) => {
      const userId = await newUser()
      try {
        if (roleCode === 'partner-employee') {
          await db.userProfile.update({ where: { id: userId }, data: { roleCode } })
        }
        expect(await access(userId)).toBe(roleCode)
        const inn = freeInn()
        const first = await resolve(userId, inn)
        const organizationId = first.organization!.organizationId
        expect(await access(userId, organizationId)).toBe('partner-manager')
        expect((await representative(userId, organizationId)).profile?.canInvite).toBe(true)
        expect(await resolve(userId, inn)).toEqual(first)
        expect(await db.organization.count({ where: { firstRepresentativeId: userId } })).toBe(1)
        expect(await access(userId, organizationId)).toBe('partner-manager')
      } finally {
        await removeFixture([userId])
      }
    },
  )

  it.each(['partner-employee', 'partner-manager'])(
    'R3.1, R3.2 — действующий коллега сохраняет %s без права первого представителя',
    async (roleCode) => {
      const owner = await newUser()
      const colleague = await newUser()
      try {
        const inn = freeInn()
        const current = await resolve(owner, inn)
        const organizationId = current.organization!.organizationId
        await db.userProfile.update({
          where: { id: colleague },
          data: { roleCode, organizationId },
        })
        expect(await resolve(colleague, '00' + inn)).toEqual(current)
        expect(await access(colleague, organizationId)).toBe(roleCode)
        expect((await representative(colleague, organizationId)).profile?.canInvite).toBe(false)
      } finally {
        await removeFixture([owner, colleague])
      }
    },
  )

  it('R2.1 — сбой записи роли откатывает организацию и членство', async () => {
    const userId = await newUser()
    const inn = freeInn()
    try {
      await db.userProfile.update({ where: { id: userId }, data: { roleCode: 'partner-employee' } })

      // Ошибка после настоящего UPDATE, пока транзакция ещё не зафиксирована.
      const interrupted = db.$extends({
        query: {
          userProfile: {
            async update({ args, query }) {
              const result = await query(args)
              if (result.roleCode === 'partner-manager') throw new Error('Ошибка назначения роли')
              return result
            },
          },
        },
      })
      const repository = new PrismaProfileRepository(interrupted as unknown as PartnersDatabase)
      await expect(repository.resolveOrganization(userId, inn)).rejects.toThrow(
        'Ошибка назначения роли',
      )
      expect(await db.organization.findUnique({ where: { inn } })).toBeNull()
      expect(await db.userProfile.findUniqueOrThrow({ where: { id: userId } })).toMatchObject({
        organizationId: null,
        roleCode: 'partner-employee',
      })
    } finally {
      await removeFixture([userId])
    }
  })

  it('R2.2, R4.1 — назначает одного первого представителя при конкуренции за ИНН', async () => {
    const users = await Promise.all([newUser(), newUser()])
    try {
      await db.userProfile.updateMany({
        where: { id: { in: users } },
        data: { roleCode: 'partner-employee' },
      })
      const inn = freeInn()
      const results = await Promise.allSettled(
        users.map((userId) => resolve(userId, inn, 'Название')),
      )
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
      const winner = results.findIndex((result) => result.status === 'fulfilled')
      const other = users[1 - winner]!
      expect(results[1 - winner]).toMatchObject({
        status: 'rejected',
        reason: { code: status.ALREADY_EXISTS, details: 'invitation_required' },
      })
      const owner = users[winner]!
      const { organization } = await resolve(owner, inn)
      expect(organization).toMatchObject({ inn, customerName: 'Название' })
      const id = organization!.organizationId
      expect(await db.organization.findUniqueOrThrow({ where: { inn } })).toMatchObject({
        id,
        firstRepresentativeId: owner,
      })
      expect(await access(owner, id)).toBe('partner-manager')
      expect(await access(other)).toBe('partner-employee')
      expect(
        (await firstValueFrom(partners.getUserProfile({ userId: other }))).profile?.organization ??
          null,
      ).toBeNull()
      expect((await representative(owner, id)).profile).toMatchObject({
        userId: owner,
        organization,
        canInvite: true,
      })
      expect(
        (await firstValueFrom(partners.getUserProfile({ userId: owner }))).profile?.organization,
      ).toEqual(organization)
      await expect(representative(other, id)).rejects.toMatchObject({ code: status.NOT_FOUND })

      // Действующее членство коллеги не даёт полномочия приглашать.
      await db.userProfile.update({ where: { id: other }, data: { organizationId: id } })
      expect((await representative(other, id)).profile).toMatchObject({
        userId: other,
        canInvite: false,
      })
      await db.userProfile.update({ where: { id: owner }, data: { organizationId: null } })
      await expect(representative(owner, id)).rejects.toMatchObject({ code: status.NOT_FOUND })
      expect(
        (await firstValueFrom(partners.getUserProfile({ userId: owner }))).profile?.canInvite,
      ).toBe(false)
      await expect(resolve(owner, inn)).rejects.toMatchObject({ code: status.ALREADY_EXISTS })
    } finally {
      await removeFixture(users)
    }
  })

  it('для одного профиля выбирает одну организацию при двух разных ИНН и повторном оформлении', async () => {
    const user = await newUser()
    const inns = [freeInn(), '00' + freeInn()]
    const results = await Promise.all(inns.map((inn) => resolve(user, inn)))
    expect(results[0]).toEqual(results[1])
    expect(await db.organization.count({ where: { inn: { in: inns } } })).toBe(1)
    expect(await resolve(user, '', 'Другое название')).toEqual(results[0])
  })

  it('проверяет формат свободного ИНН и не раскрывает чужие профили', async () => {
    const user = await newUser()
    const inn = '00' + freeInn()
    await expect(resolve(user, inn + '1')).rejects.toMatchObject({ code: status.INVALID_ARGUMENT })
    await expect(resolve(randomUUID(), inn)).rejects.toMatchObject({ code: status.NOT_FOUND })
    expect((await resolve(user, inn)).organization?.inn).toBe(inn)
    await expect(representative(user, randomUUID())).rejects.toMatchObject({
      code: status.NOT_FOUND,
    })
    await expect(representative(user, '')).rejects.toMatchObject({ code: status.INVALID_ARGUMENT })
  })

  async function invitationFixture() {
    const creator = await newUser()
    const org = (await resolve(creator, freeInn())).organization!
    const recipient = await newUser()
    const email = randomUUID() + '@example.test'
    const create = (key: string, actorUserId = creator, recipientEmail = email) =>
      firstValueFrom(
        partners.createInvitation({ actorUserId, recipientEmail, idempotencyKey: key }),
      )
    const invite = (
      idempotencyKey: string,
      roleCode: string,
      recipientEmail = email,
      actorUserId = creator,
    ) =>
      firstValueFrom(
        partners.createRoleInvitation({ actorUserId, recipientEmail, idempotencyKey, roleCode }),
      )
    const check = (invitationId: string, verifiedEmail = email, userId = recipient) =>
      firstValueFrom(partners.checkInvitation({ userId, verifiedEmail, invitationId }))
    const accept = (invitationId: string, verifiedEmail = email, actorUserId = recipient) =>
      firstValueFrom(partners.acceptInvitation({ actorUserId, verifiedEmail, invitationId }))
    const revoke = (invitationId: string, actorUserId = creator) =>
      firstValueFrom(partners.revokeInvitation({ actorUserId, invitationId }))
    onTestFinished(async () => {
      await db.invitation.deleteMany({ where: { organizationId: org.organizationId } })
      await removeFixture([creator, recipient])
    })
    return { creator, org, recipient, email, create, invite, check, accept, revoke }
  }

  describe('Приглашения через gRPC', () => {
    it('010 R1.6 — повторное чтение возвращает квитанцию и не меняет приглашение, доставку и профиль', async () => {
      const f = await invitationFixture()
      const key = randomUUID()
      const receipt = await f.invite(key, 'partner-employee')
      const readInvitation = () =>
        db.invitation.findUniqueOrThrow({ where: { id: key }, include: { delivery: true } })
      const readProfile = () => db.userProfile.findUniqueOrThrow({ where: { id: f.recipient } })
      const before = await readInvitation()
      const profile = await readProfile()
      expect(await f.check(key.toUpperCase(), f.email.toUpperCase())).toEqual(receipt)
      expect(await f.check(key)).toEqual(receipt)
      expect(await readInvitation()).toEqual(before)
      expect(await readProfile()).toEqual(profile)
      await f.accept(key)
      await expect(f.check(key)).rejects.toMatchObject({ code: status.ABORTED })
      await f.accept(key)
      expect(await access(f.recipient, f.org.organizationId)).toBe('partner-employee')
    })

    it('010 R1.6 — скрывает чужую ссылку и проверяет идентификаторы и адрес сессии', async () => {
      const f = await invitationFixture()
      const key = randomUUID()
      await f.invite(key, 'partner-manager')
      const hidden = { code: status.NOT_FOUND, details: 'Ресурс не найден' }
      await expect(f.check(randomUUID())).rejects.toMatchObject(hidden)
      await expect(f.check(key, 'other@example.test')).rejects.toMatchObject(hidden)
      await expect(f.check(key, f.email, randomUUID())).rejects.toMatchObject(hidden)
      await expect(f.check('bad')).rejects.toMatchObject({ code: status.INVALID_ARGUMENT })
      await expect(f.check(key, 'bad')).rejects.toMatchObject({ code: status.INVALID_ARGUMENT })
      await expect(f.check(key, f.email, 'bad')).rejects.toMatchObject({
        code: status.INVALID_ARGUMENT,
      })
    })

    it('010 R1.6 — после просмотра замена и отзыв закрывают и чтение, и принятие', async () => {
      const f = await invitationFixture()
      const legacy = randomUUID()
      await f.create(legacy)
      await expect(f.check(legacy)).rejects.toMatchObject({ code: status.ABORTED })
      const first = randomUUID()
      const next = randomUUID()
      await f.invite(first, 'partner-manager')
      await f.check(first)
      await f.invite(next, 'partner-employee')
      await f.check(next)
      await f.revoke(next)
      for (const id of [first, next]) {
        await expect(f.check(id)).rejects.toMatchObject({ code: status.ABORTED })
        await expect(f.accept(id)).rejects.toMatchObject({ code: status.ABORTED })
        await expect(f.check(id, 'other@example.test')).rejects.toMatchObject({
          code: status.NOT_FOUND,
        })
      }
      expect(await db.userProfile.findUniqueOrThrow({ where: { id: f.recipient } })).toMatchObject({
        organizationId: null,
        roleCode: 'partner-manager',
      })
    })

    it('010 R1.6 — членство, возникшее после просмотра, исключает вступление по ссылке', async () => {
      const f = await invitationFixture()
      const key = randomUUID()
      await f.invite(key, 'partner-employee')
      await f.check(key)
      const { organization } = await resolve(f.recipient, freeInn())
      await expect(f.check(key)).rejects.toMatchObject({ code: status.ABORTED })
      await expect(f.accept(key)).rejects.toMatchObject({ code: status.ABORTED })
      expect(await access(f.recipient, organization!.organizationId)).toBe('partner-manager')
    })

    it.each(['partner-manager', 'partner-employee'])(
      'R4.2, R4.3 — назначает %s только при вступлении, повтор не меняет роль',
      async (roleCode) => {
        const f = await invitationFixture()
        const key = randomUUID()
        const initial = roleCode === 'partner-manager' ? 'partner-employee' : 'partner-manager'
        await db.userProfile.update({ where: { id: f.recipient }, data: { roleCode: initial } })
        const [first, retry] = await Promise.all([
          f.invite(key, roleCode),
          f.invite(key, roleCode, f.email.toUpperCase()),
        ])
        expect(first).toEqual(retry)
        expect(first.invitation?.invitationId).toBe(key)
        expect(await db.invitationDelivery.count({ where: { invitationId: key } })).toBe(1)
        await expect(f.invite(key, initial)).rejects.toMatchObject({ code: status.ABORTED })
        await expect(f.create(key)).rejects.toMatchObject({ code: status.ABORTED })
        await expect(f.accept(key, 'other@example.test')).rejects.toMatchObject({
          code: status.NOT_FOUND,
        })
        expect(
          await db.userProfile.findUniqueOrThrow({ where: { id: f.recipient } }),
        ).toMatchObject({ organizationId: null, roleCode: initial })
        await f.accept(key)
        expect(await access(f.recipient, f.org.organizationId)).toBe(roleCode)
        expect((await representative(f.recipient, f.org.organizationId)).profile?.canInvite).toBe(
          false,
        )
        await expect(
          f.invite(randomUUID(), roleCode, 'next@example.test', f.recipient),
        ).rejects.toMatchObject({ code: status.PERMISSION_DENIED })
        await db.userProfile.update({ where: { id: f.recipient }, data: { roleCode: initial } })
        await f.accept(key)
        expect(await access(f.recipient, f.org.organizationId)).toBe(initial)
      },
    )

    it('R4.8 — недопустимая роль не заменяет ссылку и не ставит письмо в очередь', async () => {
      const f = await invitationFixture()
      const valid = randomUUID()
      await f.invite(valid, 'partner-employee')
      for (const role of ['', 'platform-branch-employee', 'platform-manager-employee']) {
        const key = randomUUID()
        await expect(f.invite(key, role)).rejects.toMatchObject({ code: status.INVALID_ARGUMENT })
        expect(await db.invitation.findUnique({ where: { id: key } })).toBeNull()
        expect(await db.invitationDelivery.findUnique({ where: { invitationId: key } })).toBeNull()
      }
      await f.accept(valid)
      expect(await access(f.recipient, f.org.organizationId)).toBe('partner-employee')
    })

    it('R4.6, R4.9 — при двух одновременных заменах действует только последняя роль', async () => {
      const f = await invitationFixture()
      const first = randomUUID()
      await f.invite(first, 'partner-employee')
      const keys = [randomUUID(), randomUUID()]
      await Promise.all([
        f.invite(keys[0]!, 'partner-employee'),
        f.invite(keys[1]!, 'partner-manager'),
      ])
      const records = await db.invitation.findMany({
        where: { id: { in: [first, ...keys] } },
        take: 3,
      })
      const active = records.filter((row) => row.state === 'pending')
      expect(active).toHaveLength(1)
      expect(keys).toContain(active[0]!.id)
      const replaced = records.filter((row) => row.state === 'replaced')
      expect(replaced).toHaveLength(2)
      for (const row of replaced)
        await expect(f.accept(row.id)).rejects.toMatchObject({ code: status.ABORTED })
      await f.accept(active[0]!.id)
      expect(await access(f.recipient, f.org.organizationId)).toBe(active[0]!.roleCode)
    })

    it('R4.3 — новое приглашение не меняет роль действующего участника', async () => {
      const f = await invitationFixture()
      const first = randomUUID()
      await f.invite(first, 'partner-employee')
      await f.accept(first)
      const next = randomUUID()
      await f.invite(next, 'partner-manager')
      await expect(f.accept(next)).rejects.toMatchObject({ code: status.ABORTED })
      expect(await access(f.recipient, f.org.organizationId)).toBe('partner-employee')
    })

    it('отличает транспортный повтор от замены и скрывает приглашение от другого адреса', async () => {
      const f = await invitationFixture()
      const key = randomUUID()
      const [first, retry] = await Promise.all([
        f.create(key),
        f.create(key, f.creator, f.email.toUpperCase()),
      ])
      expect(first).toEqual(retry)
      expect(first.invitation?.invitationId).toBe(key)
      await expect(f.create(key, f.creator, 'other@example.test')).rejects.toMatchObject({
        code: status.ABORTED,
      })
      await expect(f.create('bad')).rejects.toMatchObject({ code: status.INVALID_ARGUMENT })
      await expect(f.create(randomUUID(), f.recipient)).rejects.toMatchObject({
        code: status.PERMISSION_DENIED,
      })
      await expect(f.create(key, f.recipient)).rejects.toMatchObject({ code: status.ABORTED })
      await expect(f.accept(key)).rejects.toMatchObject({ code: status.ABORTED })
      expect(await db.userProfile.findUniqueOrThrow({ where: { id: f.recipient } })).toMatchObject({
        organizationId: null,
        roleCode: 'partner-manager',
      })
      const replacement = randomUUID()
      await f.invite(replacement, 'partner-employee')
      await expect(f.create(randomUUID())).rejects.toMatchObject({ code: status.ABORTED })
      expect(await f.create(key)).toEqual(first)
      await expect(f.accept(key)).rejects.toMatchObject({ code: status.ABORTED })
      await expect(f.accept(replacement, 'other@example.test')).rejects.toMatchObject({
        code: status.NOT_FOUND,
      })
      await expect(f.revoke(replacement, f.recipient)).rejects.toMatchObject({
        code: status.NOT_FOUND,
      })
      await expect(representative(f.recipient, f.org.organizationId)).rejects.toMatchObject({
        code: status.NOT_FOUND,
      })
      await f.accept(replacement, f.email.toUpperCase())
      expect((await representative(f.recipient, f.org.organizationId)).profile?.canInvite).toBe(
        false,
      )
      await expect(f.revoke(replacement)).rejects.toMatchObject({ code: status.ABORTED })
      await db.userProfile.update({ where: { id: f.recipient }, data: { organizationId: null } })
      await f.accept(replacement)
      await expect(representative(f.recipient, f.org.organizationId)).rejects.toMatchObject({
        code: status.NOT_FOUND,
      })
    })

    it('R4.4, R4.7 — сохраняет другое членство и допускает повтор отзыва создателем', async () => {
      const f = await invitationFixture()
      const other = await resolve(f.recipient, freeInn())
      const key = randomUUID()
      await f.invite(key, 'partner-employee')
      await expect(f.accept(key)).rejects.toMatchObject({ code: status.ABORTED })
      expect(
        (await firstValueFrom(partners.getUserProfile({ userId: f.recipient }))).profile
          ?.organization,
      ).toEqual(other.organization)
      expect(await access(f.recipient)).toBe('partner-manager')
      await f.revoke(key)
      await f.revoke(key)
      await expect(f.accept(key)).rejects.toMatchObject({ code: status.ABORTED })
    })

    it('R4.7, R4.9 — фиксирует ровно один исход гонки принятия и отзыва', async () => {
      const f = await invitationFixture()
      const key = randomUUID()
      await f.invite(key, 'partner-employee')
      const [accept, revoke] = await Promise.allSettled([f.accept(key), f.revoke(key)])
      const member = (await firstValueFrom(partners.getUserProfile({ userId: f.recipient })))
        .profile?.organization
      if (accept.status === 'fulfilled') {
        expect(revoke).toMatchObject({ status: 'rejected', reason: { code: status.ABORTED } })
        expect(member).toEqual(f.org)
        expect(await access(f.recipient)).toBe('partner-employee')
      } else {
        expect(accept.reason).toMatchObject({ code: status.ABORTED })
        expect(revoke.status).toBe('fulfilled')
        expect(member ?? null).toBeNull()
        expect(await access(f.recipient)).toBe('partner-manager')
      }
    })

    it('R4.5 — принимает до истечения пяти суток и отклоняет ровно на границе', async () => {
      const f = await invitationFixture()
      const start = Date.UTC(2026, 10, 24)
      let now = start
      const repo = new PrismaInvitations(db, () => new Date(now))
      const key = randomUUID()
      const first = await repo.create(f.creator, f.email, randomUUID(), 'partner-employee')
      const otherEmail = 'second@example.test'
      const second = await repo.create(f.creator, otherEmail, key, 'partner-employee')
      expect(second.expiresAt.getTime()).toBe(start + 5 * 24 * 60 * 60_000)
      now = second.expiresAt.getTime() - 1
      expect(await repo.check(f.recipient, f.email, first.id)).toEqual(first)
      await repo.accept(f.recipient, f.email, first.id)
      now += 1
      const expiredRecipient = await newUser()
      onTestFinished(() => removeFixture([expiredRecipient]))
      await expect(repo.check(expiredRecipient, otherEmail, key)).rejects.toThrow(
        'invitation_conflict',
      )
      await expect(repo.accept(expiredRecipient, otherEmail, key)).rejects.toThrow(
        'invitation_conflict',
      )
      expect(
        await db.userProfile.findUniqueOrThrow({ where: { id: expiredRecipient } }),
      ).toMatchObject({ organizationId: null, roleCode: 'partner-manager' })
      await expect(repo.revoke(f.creator, key)).rejects.toThrow('invitation_conflict')
    })
  })
})
