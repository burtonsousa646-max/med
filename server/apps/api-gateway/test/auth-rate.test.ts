import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EmailRateLimiter } from '../src/auth/limiter.ts'
import { RequestScope } from '../src/grpc/index.ts'
import {
  clearTestNamespace,
  establishTestGate,
  rateFixture,
  testFingerprint,
} from './auth-rate-fixture.ts'

const { settings, limiter } = rateFixture(randomBytes(32).toString('hex'), 12)
const second = new EmailRateLimiter(settings)
const visitor = () => randomBytes(32).toString('base64url')
const send = (id: string, ip = '192.0.2.1', instance = limiter) =>
  instance.assertAllowed(id, ip, new RequestScope(10_000))
const key = (kind: 'ip' | 'visitor', value: string) =>
  `auth-rate:${settings.scope}:${kind}:` +
  createHmac('sha256', settings.rateSecret)
    .update(JSON.stringify([kind, value]))
    .digest('hex')

beforeAll(async () => {
  await Promise.all([limiter.connection.connect(), second.connection.connect()])
})
beforeEach(async () => {
  await clearTestNamespace(limiter, settings)
})
afterAll(async () => {
  await clearTestNamespace(limiter, settings)
  limiter.connection.close()
  second.connection.close()
})

describe('005/R1.3: устойчивый распределённый ограничитель', () => {
  it('первый пустой Redis закрывает все экземпляры на полное двухчасовое окно', async () => {
    const before = Date.now()
    await expect(send(visitor())).rejects.toMatchObject({ status: 503 })
    const gate = await limiter.connection.current().get('auth-rate:gate')
    expect(gate?.startsWith(testFingerprint(settings) + ':')).toBe(true)
    const until = Number(gate?.split(':')[1])
    expect(until).toBeGreaterThanOrEqual(before + 7_200_000)
    expect(until).toBeLessThanOrEqual(Date.now() + 7_200_000)
    await expect(send(visitor(), '192.0.2.2', second)).rejects.toMatchObject({ status: 503 })
  })

  it('разрешает запрос на границе полного окна и повторно закрывает после удаления маркера', async () => {
    const client = limiter.connection.current()
    await client.eval(
      `local t = redis.call('TIME'); local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000); redis.call('SET', KEYS[1], ARGV[1] .. ':' .. tostring(now)); return now`,
      { keys: ['auth-rate:gate'], arguments: [testFingerprint(settings)] },
    )
    await expect(send(visitor())).resolves.toBeUndefined()
    await client.del('auth-rate:gate')
    await expect(send(visitor())).rejects.toMatchObject({ status: 503 })
  })

  it('удаляет записи возрастом от двух часов включительно', async () => {
    await establishTestGate(limiter, settings)
    const ipKey = key('ip', '192.0.2.1')
    const client = limiter.connection.current()
    await client.eval(
      `local t = redis.call('TIME'); local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000); for i=1,120 do redis.call('ZADD', KEYS[1], now - 7200000, tostring(i)) end; return 1`,
      { keys: [ipKey], arguments: [] },
    )
    await expect(send(visitor())).resolves.toBeUndefined()
    expect(await client.zCard(ipKey)).toBe(1)
  })

  it('два экземпляра вместе допускают 120 разных посетителей и отклоняют 121-го', async () => {
    await establishTestGate(limiter, settings)
    const attempts = Array.from({ length: 121 }, (_, i) =>
      send(visitor(), '192.0.2.1', i % 2 ? limiter : second),
    )
    const results = await Promise.allSettled(attempts)
    expect(results.filter((entry) => entry.status === 'fulfilled')).toHaveLength(120)
    expect(results.filter((entry) => entry.status === 'rejected')).toHaveLength(1)
    await expect(send(visitor(), '192.0.2.2')).resolves.toBeUndefined()
  }, 30_000)

  it('отказ по IP не расходует бюджет посетителя и наоборот', async () => {
    const config = { ...settings, scope: settings.scope + '-small', networkLimit: 2 }
    const isolated = new EmailRateLimiter(config)
    try {
      await isolated.connection.connect()
      await establishTestGate(isolated, config)
      await isolated.assertAllowed(visitor(), '198.51.100.1', new RequestScope(3000))
      await isolated.assertAllowed(visitor(), '198.51.100.1', new RequestScope(3000))
      const rejected = visitor()
      await expect(
        isolated.assertAllowed(rejected, '198.51.100.1', new RequestScope(3000)),
      ).rejects.toMatchObject({ status: 429 })
      const client = isolated.connection.current()
      const visitorKey =
        `auth-rate:${config.scope}:visitor:` +
        createHmac('sha256', config.rateSecret)
          .update(JSON.stringify(['visitor', rejected]))
          .digest('hex')
      expect(await client.zCard(visitorKey)).toBe(0)
      await expect(
        isolated.assertAllowed(rejected, '198.51.100.2', new RequestScope(3000)),
      ).resolves.toBeUndefined()
    } finally {
      await clearTestNamespace(isolated, config)
      isolated.connection.close()
    }
  })

  it('посетитель ограничивается между разными IP; отклонённый запрос не расходует IP-бюджет', async () => {
    await establishTestGate(limiter, settings)
    const id = visitor()
    for (let i = 1; i <= 15; i++) await send(id, `192.0.2.${i}`)
    await expect(send(id, '192.0.2.99')).rejects.toMatchObject({ status: 429 })
    expect(await limiter.connection.current().zCard(key('ip', '192.0.2.99'))).toBe(0)
    await expect(send(visitor(), '192.0.2.99')).resolves.toBeUndefined()
  })

  it('не работает на Redis без настроенного устойчивого AOF', async () => {
    const unsafe = new EmailRateLimiter({
      ...settings,
      url: process.env['TEST_RATE_REDIS_URL'] ?? 'redis://127.0.0.1:6380',
    })
    try {
      await unsafe.connection.connect()
      await expect(send(visitor(), '192.0.2.1', unsafe)).rejects.toMatchObject({ status: 503 })
      expect(await unsafe.connection.current().get('auth-rate:gate')).toBeNull()
    } finally {
      unsafe.connection.close()
    }
  })

  it('политики с разными секретами, порогами или повреждённым маркером закрываются', async () => {
    await establishTestGate(limiter, settings)
    for (const delta of [
      { rateSecret: randomBytes(32).toString('hex') },
      { cookieSecret: randomBytes(32).toString('hex') },
      { networkLimit: 121 },
    ]) {
      const mismatched = new EmailRateLimiter({ ...settings, ...delta })
      try {
        await mismatched.connection.connect()
        await expect(send(visitor(), '192.0.2.1', mismatched)).rejects.toMatchObject({
          status: 503,
        })
      } finally {
        mismatched.connection.close()
      }
    }
    await limiter.connection.current().set('auth-rate:gate', 'broken')
    await expect(send(visitor())).rejects.toMatchObject({ status: 503 })
  })

  it('несовпадающий scope закрыт, а согласованная реплика продолжает работать', async () => {
    await establishTestGate(limiter, settings)
    const other = { ...settings, scope: settings.scope + '-other' }
    const mismatched = new EmailRateLimiter(other)
    try {
      await mismatched.connection.connect()
      const gate = await limiter.connection.current().get('auth-rate:gate')
      await expect(send(visitor(), '192.0.2.1', mismatched)).rejects.toMatchObject({ status: 503 })
      expect(await limiter.connection.current().get('auth-rate:gate')).toBe(gate)
      expect(await limiter.connection.current().keys(`auth-rate:${other.scope}:*`)).toEqual([])
      await expect(send(visitor())).resolves.toBeUndefined()
    } finally {
      mismatched.connection.close()
    }
  })

  it('при одновременной инициализации разных scope допускается только победившая политика', async () => {
    const otherSettings = { ...settings, scope: settings.scope + '-other' }
    const other = new EmailRateLimiter(otherSettings)
    try {
      await other.connection.connect()
      const initial = await Promise.allSettled([
        send(visitor()),
        send(visitor(), '192.0.2.2', other),
      ])
      expect(initial.filter((result) => result.status === 'rejected')).toHaveLength(2)
      const client = limiter.connection.current()
      const gate = await client.get('auth-rate:gate')
      const winner = gate?.split(':')[0]
      expect([testFingerprint(settings), testFingerprint(otherSettings)]).toContain(winner)
      await client.set('auth-rate:gate', `${winner}:0`)
      const after = await Promise.allSettled([send(visitor()), send(visitor(), '192.0.2.2', other)])
      expect(after.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
      expect(after.filter((result) => result.status === 'rejected')).toHaveLength(1)
    } finally {
      await clearTestNamespace(other, otherSettings)
      other.connection.close()
    }
  })

  it('потерянный ответ Redis не повторяется и сохраняет возможное списание', async () => {
    await establishTestGate(limiter, settings)
    const id = visitor()
    const current = limiter.connection.current.bind(limiter.connection)
    const connection = current()
    let executions = 0
    const uncertain = {
      configGet: connection.configGet.bind(connection),
      info: connection.info.bind(connection),
      eval: async (source: string, options: { keys: string[]; arguments: string[] }) => {
        executions++
        await connection.eval(source, options)
        throw new Error('Ответ Redis потерян')
      },
    }
    const spy = vi
      .spyOn(limiter.connection, 'current')
      .mockReturnValue(uncertain as unknown as ReturnType<typeof current>)
    try {
      await expect(send(id)).rejects.toMatchObject({ status: 503 })
      expect(executions).toBe(1)
    } finally {
      spy.mockRestore()
    }
    for (let i = 0; i < 14; i++) await send(id)
    await expect(send(id)).rejects.toMatchObject({ status: 429 })
  })

  it('не пишет сетевые адреса и visitor ID в диагностику', async () => {
    await establishTestGate(limiter, settings)
    const diagnostics: string[] = []
    const observed = new EmailRateLimiter(settings, (reason) => diagnostics.push(reason))
    const id = randomUUID()
    try {
      await observed.connection.connect()
      await send(id, '203.0.113.7', observed)
    } finally {
      observed.connection.close()
    }
    expect(diagnostics).toEqual(['auth_rate_allowed'])
    expect(JSON.stringify(diagnostics)).not.toContain(id)
    expect(JSON.stringify(diagnostics)).not.toContain('203.0.113.7')
  })
})
