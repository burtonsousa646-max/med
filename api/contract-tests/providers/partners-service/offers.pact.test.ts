import { randomUUID, X509Certificate } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer, type AddressInfo, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connect } from 'node:tls'
import { fileURLToPath } from 'node:url'
import { Verifier } from '@pact-foundation/pact'
import { afterAll, beforeAll, expect, it, onTestFinished } from 'vitest'
import { readPartnersConfig } from '@server/shared/config/src'
import { createPartnersApp } from '@server/apps/partners-service/src'
import {
  PARTNERS_DATABASE,
  type PartnersDatabase,
} from '@server/apps/partners-service/src/infrastructure/prisma'
import { availablePort, certificates, salesPointFixture } from '@server/apps/partners-service/test'
import { bundle, secureDirectory } from '@server/apps/offers-service/test'

let server: Awaited<ReturnType<typeof createPartnersApp>> | undefined
let db: PartnersDatabase
let port: number
let directory: string

/** Клиент и сервер используют временный центр сертификации только для этого набора тестов. */
function files(name: string) {
  return {
    ca: join(directory, 'ca.pem'),
    key: join(directory, name + '.key'),
    cert: join(directory, name + '.pem'),
  }
}

/** Регистрация привязана к самому сертификату, а не к заявленному имени сервиса. */
function fingerprint(name: string) {
  return new X509Certificate(readFileSync(files(name).cert)).fingerprint256
    .replaceAll(':', '')
    .toLowerCase()
}

/** Подключает настоящий клиент Offers и освобождает канал даже при ошибке проверки. */
function client(name = 'offers', timeoutMs = 3000, targetPort = port) {
  const adapter = secureDirectory({
    ...files(name),
    target: 'localhost:' + String(targetPort),
    timeoutMs,
  })
  onTestFinished(() => {
    adapter.onModuleDestroy()
  })
  return adapter
}

beforeAll(async () => {
  const url = process.env['TEST_PARTNERS_DATABASE_URL']
  if (!url || !new URL(url).pathname.endsWith('_test'))
    throw new Error('Нужна тестовая база Partners')
  directory = mkdtempSync(join(tmpdir(), 'offers-directory-'))
  certificates(directory)
  port = await availablePort()
  let main = await availablePort()
  while (main === port) main = await availablePort()
  const tls = files('localhost')
  const config = readPartnersConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'error',
    PARTNERS_DATABASE_URL: url,
    PARTNERS_GRPC_PORT: String(main),
    PARTNERS_SALES_POINTS_GRPC_PORT: String(port),
    PARTNERS_SALES_POINTS_TLS_CA_FILE: tls.ca,
    PARTNERS_SALES_POINTS_TLS_CERT_FILE: tls.cert,
    PARTNERS_SALES_POINTS_TLS_KEY_FILE: tls.key,
    PARTNERS_SALES_POINTS_CLIENT_CERTIFICATES: JSON.stringify({
      [fingerprint('offers')]: 'offers-service',
      [fingerprint('launcher')]: 'campaign-launcher-service',
    }),
  })
  server = await createPartnersApp({ ...config, http: { host: '127.0.0.1', port: 0 } })
  await server.listen()
  db = server.app.get<PartnersDatabase>(PARTNERS_DATABASE)
})
afterAll(async () => {
  await server?.close()
  if (directory) rmSync(directory, { recursive: true, force: true })
})

/** Закрывает временный порт и все соединения, в том числе при незавершённом TLS. */
async function localPort(handle?: (socket: Socket) => void) {
  const sockets = new Set<Socket>()
  const bridge = createServer((socket) => {
    sockets.add(socket)
    socket.on('error', () => socket.destroy())
    socket.on('close', () => sockets.delete(socket))
    handle?.(socket)
  })
  await new Promise<void>((resolve, reject) => {
    bridge.once('error', reject)
    bridge.listen(0, '127.0.0.1', resolve)
  })
  onTestFinished(async () => {
    for (const socket of sockets) socket.destroy()
    await new Promise<void>((resolve) =>
      bridge.close(() => {
        resolve()
      }),
    )
  })
  return (bridge.address() as AddressInfo).port
}

/** Локальный транспорт Pact добавляет клиентский сертификат к неизменённому HTTP/2 потоку. */
async function pactTransport() {
  const tls = files('offers')
  const options = {
    host: '127.0.0.1',
    port,
    servername: 'localhost',
    ALPNProtocols: ['h2'],
    ca: readFileSync(tls.ca),
    key: readFileSync(tls.key),
    cert: readFileSync(tls.cert),
  }
  return localPort((socket) => {
    const upstream = connect(options)
    upstream.on('error', () => socket.destroy())
    socket.on('close', () => upstream.destroy())
    upstream.on('close', () => socket.destroy())
    socket.pipe(upstream).pipe(socket)
  })
}

it('008/T6 — Partners выполняет оба взаимодействия из Pact Offers по mTLS', async () => {
  const fixed = {
    organizationId: '018f4ca0-f068-7762-8a00-000000008061',
    salesPointId: '018f4ca0-f068-7762-8a00-000000008062',
    inn: '7707083893',
  }
  const fixture = await salesPointFixture(db, fixed)
  onTestFinished(fixture.dispose)
  await new Verifier({
    provider: 'partners-service',
    providerBaseUrl: 'http://127.0.0.1',
    transports: [{ protocol: 'grpc', port: await pactTransport() }],
    pactUrls: [
      fileURLToPath(
        new URL('../../../pacts/grpc/offers-service-partners-service.json', import.meta.url),
      ),
    ],
    stateHandlers: {
      'организация с сайтом и активной точкой': async () => {
        await db.organization.update({
          where: { id: fixed.organizationId },
          data: { website: 'https://example.test' },
        })
        await db.salesPoint.update({
          where: { id: fixed.salesPointId },
          data: { address: 'Москва' },
        })
      },
    },
  }).verifyProvider()
})

it('R7.1–5 — адрес обновляется, состав сохраняется после отключения и добавления точки', async () => {
  const f = await salesPointFixture(db)
  onTestFinished(f.dispose)
  const reader = client()
  const { campaign } = bundle()
  campaign.organizationId = f.organizationId
  campaign.salesPointIds = [f.inactive.id, f.active.id]
  const read = () => reader.read(campaign, Date.now() + 3000)
  const initial = await read()
  expect(initial.organization).toStrictEqual({
    organizationId: f.organizationId,
    inn: f.inn,
    name: 'Магазин',
  })
  expect(await reader.check(f.organizationId, f.active.id, Date.now() + 3000)).toEqual({
    belongsToOrganization: true,
    isActive: true,
  })
  await db.salesPoint.update({
    where: { id: f.active.id },
    data: { address: 'Новый адрес', isActive: false },
  })
  await db.salesPoint.create({
    data: { organizationId: f.organizationId, id: randomUUID(), name: 'Новая', address: 'Москва' },
  })
  expect(await reader.check(f.organizationId, f.active.id, Date.now() + 3000)).toEqual({
    belongsToOrganization: true,
    isActive: false,
  })
  expect((await read()).salesPoints).toStrictEqual([
    { salesPointId: f.inactive.id, name: f.inactive.name, address: f.inactive.address },
    { salesPointId: f.active.id, name: f.active.name, address: 'Новый адрес' },
  ])
  expect(
    (await reader.read({ ...campaign, salesPointIds: [] }, Date.now() + 3000)).salesPoints,
  ).toEqual([])
})

it('R7 — ошибка любого ID, сертификата или срока исключает частичную выдачу', async () => {
  const f = await salesPointFixture(db)
  onTestFinished(f.dispose)
  const other = await salesPointFixture(db)
  onTestFinished(other.dispose)
  const reader = client()
  const selection = { organizationId: f.organizationId, salesPointIds: [f.active.id] }
  const failure = { message: 'Сведения об организации временно недоступны' }
  for (const id of [other.active.id, randomUUID(), f.active.id, 'bad']) {
    await expect(
      reader.read({ ...selection, salesPointIds: [f.active.id, id] }, Date.now() + 3000),
    ).rejects.toMatchObject(failure)
  }
  for (const identity of ['launcher', 'other']) {
    await expect(client(identity).read(selection, Date.now() + 3000)).rejects.toMatchObject(failure)
  }
  await expect(reader.read(selection, Date.now() - 1)).rejects.toMatchObject(failure)
})

// Сокет принимает соединение, но не завершает TLS. В обоих случаях срабатывает меньший предел.
it.each([
  { timeoutMs: 150, budgetMs: 15000 },
  { timeoutMs: 15000, budgetMs: 150 },
])(
  'R7 — недоступный Partners ограничен сроком запроса и настройкой клиента %o',
  async ({ timeoutMs, budgetMs }) => {
    const reader = client('offers', timeoutMs, await localPort())
    const selection = { organizationId: randomUUID(), salesPointIds: [] }
    await expect(reader.read(selection, Date.now() + budgetMs)).rejects.toThrow(
      'Сведения об организации временно недоступны',
    )
  },
  5000,
)
