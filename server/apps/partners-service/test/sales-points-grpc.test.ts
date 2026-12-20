import { execFileSync } from 'node:child_process'
import { createHash, randomUUID, X509Certificate } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { credentials, status, type ChannelCredentials } from '@grpc/grpc-js'
import { ClientGrpcProxy } from '@nestjs/microservices'
import { readPartnersConfig } from '@platform/config'
import { protoPath, PROTO_LOADER_OPTIONS } from '@platform/contracts'
import type { PartnersServiceClient } from '@platform/contracts/partners/v1/partners'
import { firstValueFrom } from 'rxjs'
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from 'vitest'
import { createPartnersApp } from '../src/app.ts'
import { PARTNERS_DATABASE, type PartnersDatabase } from '../src/infrastructure/prisma'
import { salesPointFixture } from './sales-point-fixture.ts'

/** Создаёт на время теста отдельный CA и удостоверения клиента и сервера. */
function certificates(dir: string) {
  const openssl = (...args: string[]) =>
    execFileSync('openssl', args, { cwd: dir, stdio: 'ignore' })
  openssl(
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-subj',
    '/CN=test-ca',
    '-days',
    '1',
    '-keyout',
    'ca.key',
    '-out',
    'ca.pem',
  )
  for (const name of ['localhost', 'offers', 'launcher', 'other']) {
    openssl(
      'req',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-subj',
      '/CN=' + name,
      '-addext',
      'subjectAltName=DNS:' + name + ',IP:127.0.0.1',
      '-keyout',
      name + '.key',
      '-out',
      name + '.csr',
    )
    openssl(
      'x509',
      '-req',
      '-in',
      name + '.csr',
      '-CA',
      'ca.pem',
      '-CAkey',
      'ca.key',
      '-CAcreateserial',
      '-copy_extensions',
      'copy',
      '-days',
      '1',
      '-out',
      name + '.pem',
    )
  }
}

/** Выбирает свободный локальный порт для тестового сервиса. */
async function availablePort() {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as AddressInfo).port
  await new Promise<void>((resolve, reject) =>
    server.close((error) => {
      if (error) reject(error)
      else resolve()
    }),
  )
  return port
}

describe('006/T12, T14 — справочники Partners по gRPC', () => {
  const clients: ClientGrpcProxy[] = []
  let service: Awaited<ReturnType<typeof createPartnersApp>> | undefined
  let db: PartnersDatabase
  let directory: string
  let offers: PartnersServiceClient
  let launcher: PartnersServiceClient
  let unknown: PartnersServiceClient
  let plain: PartnersServiceClient
  let anonymous: PartnersServiceClient

  /** Подключает сгенерированный интерфейс к настоящему gRPC-серверу. */
  function connect(port: number, channel: ChannelCredentials) {
    const client = new ClientGrpcProxy({
      url: 'localhost:' + String(port),
      package: 'platform.partners.v1',
      protoPath: protoPath('partners/v1/partners.proto'),
      loader: { ...PROTO_LOADER_OPTIONS, includeDirs: [...PROTO_LOADER_OPTIONS.includeDirs] },
      credentials: channel,
    })
    clients.push(client)
    return client.getService<PartnersServiceClient>('PartnersService')
  }

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'partners-points-'))
    certificates(directory)
    const read = (file: string) => readFileSync(join(directory, file))
    const hash = (name: string) =>
      createHash('sha256')
        .update(new X509Certificate(read(name + '.pem')).raw)
        .digest('hex')
    const port = await availablePort()
    let grpcPort = await availablePort()
    while (grpcPort === port) grpcPort = await availablePort()
    const databaseUrl = process.env['TEST_PARTNERS_DATABASE_URL']
    if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith('_test'))
      throw new Error('Нужна тестовая база Partners')
    const config = readPartnersConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
      PARTNERS_DATABASE_URL: databaseUrl,
      PARTNERS_GRPC_PORT: String(grpcPort),
      PARTNERS_SALES_POINTS_GRPC_PORT: String(port),
      PARTNERS_SALES_POINTS_TLS_CA_FILE: join(directory, 'ca.pem'),
      PARTNERS_SALES_POINTS_TLS_CERT_FILE: join(directory, 'localhost.pem'),
      PARTNERS_SALES_POINTS_TLS_KEY_FILE: join(directory, 'localhost.key'),
      PARTNERS_SALES_POINTS_CLIENT_CERTIFICATES: JSON.stringify({
        [hash('offers')]: 'offers-service',
        [hash('launcher')]: 'campaign-launcher-service',
      }),
    })
    service = await createPartnersApp({ ...config, http: { host: '127.0.0.1', port: 0 } })
    await service.listen()
    db = service.app.get<PartnersDatabase>(PARTNERS_DATABASE)
    const secure = (name: string) =>
      connect(port, credentials.createSsl(read('ca.pem'), read(name + '.key'), read(name + '.pem')))
    offers = secure('offers')
    launcher = secure('launcher')
    unknown = secure('other')
    anonymous = connect(port, credentials.createSsl(read('ca.pem')))
    plain = connect(grpcPort, credentials.createInsecure())
  }, 30000)

  afterAll(async () => {
    for (const client of clients) client.close()
    await service?.close()
    if (directory) rmSync(directory, { recursive: true, force: true })
  })

  it('R5.1, R5.3, R5.5 — Offers получает актуальную карточку без контактов и активности', async () => {
    const f = await salesPointFixture(db)
    onTestFinished(f.dispose)
    const organizationId = f.organizationId
    const request = { organizationId, salesPointIds: [f.inactive.id] }
    const first = await firstValueFrom(offers.getOfferOrganization(request))
    expect(first.organization).toEqual({ organizationId, inn: f.inn, name: 'Магазин' })
    expect(first.salesPoints).toEqual([
      { salesPointId: f.inactive.id, name: f.inactive.name, address: f.inactive.address },
    ])
    const website = 'https://example.test'
    await db.organization.update({
      where: { id: organizationId },
      data: { website, customerName: null },
    })
    const second = await firstValueFrom(
      offers.getOfferOrganization({ organizationId, salesPointIds: [] }),
    )
    expect(second.organization).toMatchObject({ organizationId, inn: f.inn, name: '', website })
    expect(second.salesPoints).toEqual([])
  })

  it('R5.2 — Launcher видит активность, но карточка разрешена только Offers', async () => {
    const f = await salesPointFixture(db)
    onTestFinished(f.dispose)
    const organizationId = f.organizationId
    for (const client of [offers, launcher]) {
      for (const point of [f.active, f.inactive]) {
        expect(
          await firstValueFrom(
            client.checkSalesPointOrganization({ organizationId, salesPointId: point.id }),
          ),
        ).toEqual({
          belongsToOrganization: true,
          isActive: point.id === f.active.id,
        })
      }
    }
    await expect(
      firstValueFrom(launcher.getOfferOrganization({ organizationId, salesPointIds: [] })),
    ).rejects.toMatchObject({ code: status.PERMISSION_DENIED })
  })

  it('R5.4 — отклоняет смешанную выборку, неизвестные и дублирующиеся ID', async () => {
    const f = await salesPointFixture(db)
    onTestFinished(f.dispose)
    const other = await salesPointFixture(db)
    onTestFinished(other.dispose)
    const organizationId = f.organizationId
    for (const salesPointId of [other.active.id, randomUUID()]) {
      await expect(
        firstValueFrom(
          offers.getOfferOrganization({
            organizationId,
            salesPointIds: [f.active.id, salesPointId],
          }),
        ),
      ).rejects.toMatchObject({ code: status.NOT_FOUND })
      await expect(
        firstValueFrom(launcher.checkSalesPointOrganization({ organizationId, salesPointId })),
      ).rejects.toMatchObject({ code: status.NOT_FOUND })
    }
    await expect(
      firstValueFrom(
        offers.getOfferOrganization({ organizationId, salesPointIds: [f.active.id, f.active.id] }),
      ),
    ).rejects.toMatchObject({ code: status.INVALID_ARGUMENT })
    await expect(
      firstValueFrom(offers.checkSalesPointOrganization({ organizationId, salesPointId: 'bad' })),
    ).rejects.toMatchObject({ code: status.INVALID_ARGUMENT })
  })

  it('изолирует порты и проверяет вызывающий сервис до разбора UUID', async () => {
    const request = { organizationId: 'bad', salesPointIds: [] }
    await expect(firstValueFrom(unknown.getOfferOrganization(request))).rejects.toMatchObject({
      code: status.PERMISSION_DENIED,
    })
    await expect(
      firstValueFrom(
        unknown.checkSalesPointOrganization({ organizationId: 'bad', salesPointId: 'bad' }),
      ),
    ).rejects.toMatchObject({ code: status.PERMISSION_DENIED })
    await expect(firstValueFrom(anonymous.getOfferOrganization(request))).rejects.toMatchObject({
      code: status.UNAVAILABLE,
    })
    await expect(firstValueFrom(plain.getOfferOrganization(request))).rejects.toMatchObject({
      code: status.UNIMPLEMENTED,
    })
    await expect(
      firstValueFrom(offers.getUserProfile({ userId: randomUUID() })),
    ).rejects.toMatchObject({ code: status.UNIMPLEMENTED })
  })

  describe('006/T14 — филиалы сотрудников и регионов', () => {
    /** Каждая проверка использует собственные роли, два филиала и изолированный журнал. */
    async function fixture() {
      const actorUserId = randomUUID()
      const employeeId = randomUUID()
      const partnerId = randomUUID()
      const branchId = randomUUID()
      const next = randomUUID()
      const ids = [actorUserId, employeeId, partnerId]
      const branches = [branchId, next]
      onTestFinished(async () => {
        await db.employeeBranchAssignment.deleteMany({ where: { employeeId: { in: ids } } })
        await db.branchRegion.deleteMany({ where: { branchId: { in: branches } } })
        await db.branch.deleteMany({ where: { id: { in: branches } } })
        await db.userProfile.deleteMany({ where: { id: { in: ids } } })
      })
      await db.userProfile.createMany({
        data: ids.map((id, index) => ({
          id,
          registrationId: randomUUID(),
          registrationEmail: id + '@example.test',
          roleCode: ['platform-manager-employee', 'platform-branch-employee', 'partner-manager'][
            index
          ]!,
        })),
      })
      await db.branch.createMany({ data: branches.map((id) => ({ id })) })
      const command = {
        actorUserId,
        employeeId,
        branchId,
        idempotencyKey: randomUUID(),
        expectedRevision: 0,
      }
      const assign = (changes: Partial<typeof command> = {}) =>
        firstValueFrom(plain.assignEmployeeBranch({ ...command, ...changes }))
      const access = () => firstValueFrom(plain.getUserAccess({ userId: employeeId }))
      return { command, next, partnerId, assign, access }
    }

    it('010 R4.9 — перевод виден сразу, повтор первой команды не откатывает перевод', async () => {
      const { assign, command, access, next } = await fixture()
      const { employeeId, branchId, actorUserId } = command
      expect((await access()).branchId).toBeUndefined()
      const initial = { branchId, revision: 1 }
      expect(await Promise.all([assign(), assign()])).toEqual([initial, initial])
      expect((await access()).branchId).toBe(branchId)
      for (const change of [
        { idempotencyKey: randomUUID() },
        { expectedRevision: 1 },
        { branchId: next },
      ]) {
        await expect(assign(change)).rejects.toMatchObject({ code: status.ABORTED })
      }
      const move = { branchId: next, expectedRevision: 1, idempotencyKey: randomUUID() }
      expect(await assign(move)).toEqual({ branchId: next, revision: 2 })
      expect(await assign()).toEqual(initial)
      expect((await access()).branchId).toBe(next)
      const log = await db.employeeBranchAssignment.findMany({
        where: { employeeId },
        orderBy: { revision: 'asc' },
      })
      expect(log).toMatchObject([
        { actorUserId, branchId, revision: 1n },
        { actorUserId, branchId: next, revision: 2n },
      ])
      await db.userProfile.update({
        where: { id: actorUserId },
        data: { roleCode: 'partner-manager' },
      })
      await expect(assign()).rejects.toMatchObject({ code: status.PERMISSION_DENIED })
      await db.userProfile.update({
        where: { id: employeeId },
        data: { roleCode: 'partner-manager' },
      })
      expect((await access()).branchId).toBeUndefined()
      await expect(
        firstValueFrom(plain.getUserAccess({ userId: employeeId, organizationId: randomUUID() })),
      ).rejects.toMatchObject({ code: status.NOT_FOUND })
    })

    it('010 R4.11 — отклоняет чужую роль, неизвестный филиал и вызов с порта Launcher', async () => {
      const { command, assign, partnerId } = await fixture()
      for (const change of [
        { actorUserId: command.employeeId },
        { actorUserId: partnerId },
        { employeeId: partnerId },
        { employeeId: command.actorUserId },
      ]) {
        await expect(assign(change)).rejects.toMatchObject({ code: status.PERMISSION_DENIED })
      }
      await expect(assign({ branchId: randomUUID() })).rejects.toMatchObject({
        code: status.NOT_FOUND,
      })
      await expect(firstValueFrom(launcher.assignEmployeeBranch(command))).rejects.toMatchObject({
        code: status.UNIMPLEMENTED,
      })
      expect(
        await db.employeeBranchAssignment.count({ where: { employeeId: command.employeeId } }),
      ).toBe(0)
    })

    it('из двух одновременных назначений с разными ключами фиксирует одно', async () => {
      const { assign, next, access } = await fixture()
      const results = await Promise.allSettled([
        assign(),
        assign({ branchId: next, idempotencyKey: randomUUID() }),
      ])
      const winner = results.find((row) => row.status === 'fulfilled')
      expect(winner?.value).toEqual({ branchId: (await access()).branchId, revision: 1 })
      expect(results.find((row) => row.status === 'rejected')).toMatchObject({
        reason: { code: status.ABORTED },
      })
    })

    it('004 R9.6 — только Launcher получает филиал при полном однозначном покрытии', async () => {
      const {
        command: { branchId },
        next,
      } = await fixture()
      const a = randomUUID(),
        b = randomUUID(),
        c = randomUUID(),
        missing = randomUUID()
      await db.branchRegion.createMany({
        data: [
          { regionId: a, branchId },
          { regionId: b, branchId },
          { regionId: c, branchId: next },
        ],
      })
      const resolve = (regionIds: string[]) =>
        firstValueFrom(launcher.resolvePlacementBranch({ regionIds }))
      expect((await resolve([a, b, a])).branchId).toBe(branchId)
      for (const ids of [[], [a, missing], [a, c], [missing]])
        expect((await resolve(ids)).branchId).toBeUndefined()
      await db.branchRegion.create({ data: { regionId: a, branchId: next } })
      for (const ids of [[a], [a, missing]]) expect((await resolve(ids)).branchId).toBeUndefined()
      await expect(
        firstValueFrom(offers.resolvePlacementBranch({ regionIds: [a] })),
      ).rejects.toMatchObject({ code: status.PERMISSION_DENIED })
      await expect(
        firstValueFrom(plain.resolvePlacementBranch({ regionIds: [a] })),
      ).rejects.toMatchObject({ code: status.UNIMPLEMENTED })
    })
  })
})
