import { execFileSync } from 'node:child_process'
import { createHash, randomUUID, X509Certificate } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { credentials, status, type ChannelCredentials } from '@grpc/grpc-js'
import { ClientGrpcProxy } from '@nestjs/microservices'
import { readOffersConfig } from '@platform/config'
import { protoPath, PROTO_LOADER_OPTIONS } from '@platform/contracts'
import type { OffersServiceClient } from '@platform/contracts/offers/v1/offers'
import { firstValueFrom } from 'rxjs'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { LAUNCHER_FINGERPRINTS } from '../src/presentation/campaigns.controller.ts'
import { createOffersApp } from '../src/app.ts'
import { OFFERS_DATABASE, type OffersDatabase } from '../src/infrastructure/prisma/database.ts'
import { PrismaOfferRepository } from '../src/infrastructure/prisma/offer-repository.ts'
import { bundle } from './offer-fixture.ts'
import type { CampaignKey } from '../src/domain/campaign-keys.ts'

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
  for (const name of ['localhost', 'launcher', 'other']) {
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

describe('008/T7 — закрытое чтение кабинета по gRPC', () => {
  const sourceId = randomUUID()
  const clients: ClientGrpcProxy[] = []
  let service: Awaited<ReturnType<typeof createOffersApp>> | undefined
  let db: OffersDatabase
  let directory: string
  let launcher: OffersServiceClient
  let unknown: OffersServiceClient
  let plain: OffersServiceClient
  let anonymous: OffersServiceClient
  const createdCampaigns: string[] = []
  let repository: PrismaOfferRepository

  /** Подключает сгенерированный интерфейс к настоящему gRPC-серверу. */
  function connect(port: number, channel: ChannelCredentials) {
    const client = new ClientGrpcProxy({
      url: 'localhost:' + String(port),
      package: 'platform.offers.v1',
      protoPath: protoPath('offers/v1/offers.proto'),
      loader: { ...PROTO_LOADER_OPTIONS, includeDirs: [...PROTO_LOADER_OPTIONS.includeDirs] },
      credentials: channel,
    })
    clients.push(client)
    return client.getService<OffersServiceClient>('OffersService')
  }

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'offers-cabinet-'))
    certificates(directory)
    const read = (file: string) => readFileSync(join(directory, file))
    const hash = (name: string) =>
      createHash('sha256')
        .update(new X509Certificate(read(name + '.pem')).raw)
        .digest('hex')
    const databaseUrl = process.env['TEST_OFFERS_DATABASE_URL']
    if (!databaseUrl || new URL(databaseUrl).pathname !== '/offers_service_test')
      throw new Error('Нужна тестовая БД Offers')
    const port = await availablePort()
    let healthPort = await availablePort()
    while (healthPort === port) healthPort = await availablePort()
    const config = readOffersConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
      OFFERS_DATABASE_URL: databaseUrl,
      OFFERS_GRPC_PORT: String(healthPort),
      OFFERS_CABINET_GRPC_PORT: String(port),
      OFFERS_CABINET_TLS_CA_FILE: join(directory, 'ca.pem'),
      OFFERS_CABINET_TLS_CERT_FILE: join(directory, 'localhost.pem'),
      OFFERS_CABINET_TLS_KEY_FILE: join(directory, 'localhost.key'),
      OFFERS_CABINET_LAUNCHER_FINGERPRINTS: hash('launcher'),
      OFFERS_CABINET_SOURCE_ID: sourceId,
    })
    service = await createOffersApp({ ...config, http: { host: '127.0.0.1', port: 0 } })
    await service.listen()
    db = service.app.get<OffersDatabase>(OFFERS_DATABASE)
    repository = new PrismaOfferRepository(db)
    const secure = (name: string) =>
      connect(port, credentials.createSsl(read('ca.pem'), read(name + '.key'), read(name + '.pem')))
    launcher = secure('launcher')
    unknown = secure('other')
    anonymous = connect(port, credentials.createSsl(read('ca.pem')))
    plain = connect(healthPort, credentials.createInsecure())
  }, 30000)

  afterAll(async () => {
    for (const client of clients) client.close()

    // Удаляем только комплекты этого запуска в порядке внешних ключей.
    try {
      if (createdCampaigns.length) {
        const campaignId = { in: createdCampaigns }
        await db.$transaction([
          db.offerVisual.deleteMany({ where: { offer: { campaignId } } }),
          db.offer.deleteMany({ where: { campaignId } }),
          db.campaignSalesPoint.deleteMany({ where: { campaignId } }),
          db.campaign.deleteMany({ where: { id: campaignId } }),
        ])
      }
    } finally {
      await service?.close()
    }
    if (directory) rmSync(directory, { recursive: true, force: true })
  })

  /** Сохраняет комплект через действующий репозиторий T1. */
  async function save(input = bundle(), owner = sourceId) {
    input.offer.sourceId = owner
    await repository.save(input)
    createdCampaigns.push(input.campaign.id)
    return {
      organizationId: input.campaign.organizationId,
      campaignId: input.campaign.id,
      offerId: input.offer.id,
    }
  }

  /** Использует фактическую схему и сгенерированный клиент поверх mTLS. */
  function readBatch(keys: CampaignKey[], client = launcher) {
    return firstValueFrom(client.batchGetCampaignOffers({ keys }))
  }

  it('не публикует метод на открытом порту и проверяет сертификат до проверки параметров', async () => {
    await expect(readBatch([], plain)).rejects.toMatchObject({ code: status.UNIMPLEMENTED })
    await expect(readBatch([], anonymous)).rejects.toMatchObject({ code: status.UNAVAILABLE })
    await expect(readBatch([], unknown)).rejects.toMatchObject({ code: status.PERMISSION_DENIED })
    await expect(readBatch([])).rejects.toMatchObject({ code: status.INVALID_ARGUMENT })
  })

  it('проверяет допуск сертификата при каждом RPC уже открытого соединения', async () => {
    const key = await save()
    const allowed = service!.app.get<Set<string>>(LAUNCHER_FINGERPRINTS)
    const previous = [...allowed]
    await readBatch([key])
    allowed.clear()
    try {
      await expect(readBatch([key])).rejects.toMatchObject({ code: status.PERMISSION_DENIED })
    } finally {
      for (const fingerprint of previous) allowed.add(fingerprint)
    }
  })

  it('не выдаёт части пакета при чужом источнике, пропуске или перестановке частей ключей', async () => {
    const first = await save()
    const second = await save()
    const foreign = await save(bundle(), randomUUID())
    for (const keys of [
      [first, foreign],
      [first, { ...second, offerId: randomUUID() }],
      [
        { ...first, campaignId: second.campaignId },
        { ...second, campaignId: first.campaignId },
      ],
      [
        { ...first, organizationId: second.organizationId },
        { ...second, organizationId: first.organizationId },
      ],
    ]) {
      await expect(readBatch(keys)).rejects.toMatchObject({ code: status.NOT_FOUND })
    }
  })

  it('сохраняет порядок, оформление, точки и вид окончания вне периода публичного показа', async () => {
    const future = bundle()
    future.offer.startsAt = new Date('2100-01-01T00:00:00.000Z')
    future.offer.end = { date: '2100-02-01' }
    future.campaign.salesPointIds = []
    future.offer.activationUrl = 'https://example.org'
    const futureKey = await save(future)
    const expired = bundle()
    expired.offer.startsAt = new Date('2020-01-01T00:00:00Z')
    expired.offer.end = { instant: new Date('2021-01-01T00:00:00.123Z') }
    expired.offer.subtitle = 'Условия'
    expired.visual.logo = 'logo'
    expired.campaign.salesPointIds.push(randomUUID())
    const expiredKey = await save(expired)
    const stopped = bundle()
    stopped.offer.status = 'stopped'
    const stoppedKey = await save(stopped)
    const { items } = await readBatch([stoppedKey, expiredKey, futureKey])
    expect(items).toHaveLength(3)
    expect(items[0]).toMatchObject({ key: stoppedKey, status: 'stopped' })
    expect(items[1]).toMatchObject({
      key: expiredKey,
      subtitle: 'Условия',
      salesPointIds: expired.campaign.salesPointIds.sort(),
      visual: { visualId: expired.visual.id, offerId: expired.offer.id, logo: 'logo' },
      endsAt: { instant: { seconds: '1609459200', nanos: 123000000 } },
    })
    expect(items[2]).toMatchObject({
      key: futureKey,
      status: 'active',
      salesPointIds: [],
      activationUrl: future.offer.activationUrl,
      startsAt: { seconds: '4102444800' },
      endsAt: { date: '2100-02-01' },
    })
  })

  it('читает один и сто действующих офферов одним запросом на пакет', async () => {
    const keys: CampaignKey[] = []
    for (let index = 0; index < 100; index++) {
      const active = bundle()
      active.offer.startsAt = new Date('2020-01-01T00:00:00Z')
      active.offer.end = { date: '2100-01-01' }
      keys.push(await save(active))
    }

    // Служебный SELECT 1 выполняется независимо и не содержит параметров выборки.
    const query = vi.spyOn(db, '$queryRaw')
    const batches = () => query.mock.calls.filter((args) => args.length > 1).length
    try {
      for (const size of [1, 100]) {
        query.mockClear()
        const expected = keys.slice(0, size)
        const result = await readBatch(expected)
        expect(result.items.map((item) => item.key)).toEqual(expected)
        expect(batches()).toBe(1)
      }
      query.mockClear()
      await expect(readBatch([...keys, await save()])).rejects.toMatchObject({
        code: status.INVALID_ARGUMENT,
      })
      expect(batches()).toBe(0)
    } finally {
      query.mockRestore()
    }
  }, 30000)

  it('не раскрывает сведения о сбое чтения и допускает повтор', async () => {
    const key = await save()

    // Временно нарушаем полноту комплекта. Это не влияет на фоновую проверку SELECT 1.
    const visual = await db.offerVisual.delete({ where: { offerId: key.offerId } })
    try {
      await expect(readBatch([key])).rejects.toMatchObject({
        code: status.UNAVAILABLE,
        details: 'Чтение офферов временно недоступно',
      })
    } finally {
      await db.offerVisual.create({ data: visual })
    }
    expect((await readBatch([key])).items).toHaveLength(1)
  })
})
