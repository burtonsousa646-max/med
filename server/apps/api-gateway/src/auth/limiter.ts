import { createHash, createHmac } from 'node:crypto'
import { GatewayError } from '../errors.ts'
import { RedisConnection } from '../rate-limit'
import type { RequestScope } from '../grpc'

const WINDOW = 7_200_000
const VISITOR_LIMIT = 15
const script = `
local clock = redis.call('TIME')
local now = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)
local gate = redis.call('GET', KEYS[1])
if not gate then
  redis.call('SET', KEYS[1], ARGV[1] .. ':' .. tostring(now + 7200000))
  return -1
end
local fingerprint, blocked = string.match(gate, '^([a-f0-9]+):([0-9]+)$')
if not fingerprint or string.len(fingerprint) ~= 64 or not blocked then return -2 end
if fingerprint ~= ARGV[1] then return -2 end
local untilTime = tonumber(blocked)
if not untilTime then return -2 end
if now < untilTime then return -1 end
for i = 2, 3 do redis.call('ZREMRANGEBYSCORE', KEYS[i], '-inf', now - 7200000) end
if redis.call('ZCARD', KEYS[2]) >= tonumber(ARGV[2]) then return 2 end
if redis.call('ZCARD', KEYS[3]) >= 15 then return 3 end
for i = 2, 3 do
  redis.call('ZADD', KEYS[i], now, ARGV[3])
  redis.call('PEXPIRE', KEYS[i], 7200000)
end
return 1
`
export type AuthRateSettings = {
  url: string
  timeoutMs: number
  rateSecret: string
  cookieSecret: string
  scope: string
  networkLimit: number
}
const sha256 = (input: string) => createHash('sha256').update(input).digest('hex')
/** В одном Redis атомарно проверяет независимые бюджеты IP и посетителя. */
export class EmailRateLimiter {
  readonly connection: RedisConnection
  private readonly fingerprint: string
  private readonly prefix: string
  constructor(
    private readonly config: AuthRateSettings,
    private readonly diagnostic: (result: string) => void = () => {},
  ) {
    this.connection = new RedisConnection(config.url, config.timeoutMs, () => {
      this.diagnostic('auth_rate_redis_unavailable')
    })
    this.prefix = `auth-rate:${config.scope}:`
    this.fingerprint = sha256(
      JSON.stringify([
        'auth-rate-v1',
        config.scope,
        config.networkLimit,
        VISITOR_LIMIT,
        WINDOW,
        sha256(config.rateSecret),
        sha256(config.cookieSecret),
      ]),
    )
  }
  private key(kind: 'ip' | 'visitor', value: string): string {
    return (
      this.prefix +
      kind +
      ':' +
      createHmac('sha256', this.config.rateSecret)
        .update(JSON.stringify([kind, value]))
        .digest('hex')
    )
  }
  async assertAllowed(visitor: string, ip: string, scope: RequestScope): Promise<void> {
    let result: unknown
    try {
      const client = this.connection.current(scope.signal)
      const settings = await client.configGet(['appendonly', 'appendfsync', 'maxmemory-policy'])
      const persistence = await client.info('persistence')
      const replication = await client.info('replication')
      if (
        settings['appendonly'] !== 'yes' ||
        settings['appendfsync'] !== 'always' ||
        settings['maxmemory-policy'] !== 'noeviction' ||
        !/^aof_enabled:1\r?$/m.test(persistence) ||
        !/^aof_last_write_status:ok\r?$/m.test(persistence) ||
        !/^role:master\r?$/m.test(replication)
      )
        throw new Error('Redis не обеспечивает сохранность')
      result = await client.eval(script, {
        keys: ['auth-rate:gate', this.key('ip', ip), this.key('visitor', visitor)],
        arguments: [this.fingerprint, String(this.config.networkLimit), scope.requestId],
      })
    } catch {
      this.diagnostic('auth_rate_unavailable')
      throw new GatewayError(503)
    }
    if (result === 1) {
      this.diagnostic('auth_rate_allowed')
      return
    }
    if (result === 2 || result === 3) {
      this.diagnostic(result === 2 ? 'auth_rate_ip_limited' : 'auth_rate_visitor_limited')
      throw new GatewayError(429)
    }
    this.diagnostic(result === -1 ? 'auth_rate_warmup' : 'auth_rate_policy_mismatch')
    throw new GatewayError(503)
  }
}
