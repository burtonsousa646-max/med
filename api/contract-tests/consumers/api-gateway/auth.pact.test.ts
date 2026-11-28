import { fileURLToPath } from 'node:url'
import { PactV4 } from '@pact-foundation/pact'
import { describe, expect, it } from 'vitest'
import { AuthGrpcClient } from '../../../../server/apps/api-gateway/src/auth/client.ts'
import { RequestScope } from '../../../../server/apps/api-gateway/src/grpc/index.ts'

const directory = fileURLToPath(new URL('../../../pacts/grpc', import.meta.url))
const proto = fileURLToPath(new URL('../../../proto/auth/v1/auth.proto', import.meta.url))
const email = 'person@example.test'
const access = 'a'.repeat(43)
const refresh = 'r'.repeat(43)
const userId = '018f4ca0-f068-7762-8a00-000000000002'
const tokenMatcher = (example: string) => `matching(regex, '^[A-Za-z0-9_-]{43}$', '${example}')`
const expires = { seconds: "matching(type, '1800000000')", nanos: 'matching(type, 0)' }

describe('Контракт Gateway → Auth', () => {
  it('вызывает все операции входа и сессии', async () => {
    const pact = new PactV4({ consumer: 'api-gateway', provider: 'auth-service', dir: directory })
    const interactions = [
      {
        name: 'запросить проверочный код',
        state: 'адрес готов к выпуску кода',
        method: 'RequestEmailCode',
        request: { email },
        response: {},
        call: (client: AuthGrpcClient) =>
          client.requestEmailCode({ email }, new RequestScope(3000)),
      },
      {
        name: 'подтвердить проверочный код',
        state: 'проверочный код действителен',
        method: 'VerifyEmailCode',
        request: { email, code: '123456' },
        response: {
          tokens: {
            access_token: tokenMatcher(access),
            refresh_token: tokenMatcher(refresh),
            access_expires_at: expires,
          },
        },
        call: (client: AuthGrpcClient) =>
          client.verifyEmailCode({ email, code: '123456' }, new RequestScope(3000)),
      },
      {
        name: 'проверить сессию',
        state: 'сессия активна',
        method: 'ValidateSession',
        request: { access_token: access, user_activity: true },
        response: { user_id: userId, verified_email: email },
        call: (client: AuthGrpcClient) =>
          client.validateSession(
            { accessToken: access, userActivity: true },
            new RequestScope(3000),
          ),
      },
      {
        name: 'обновить сессию',
        state: 'сессия активна',
        method: 'RefreshSession',
        request: { refresh_token: refresh },
        response: { access_token: tokenMatcher(access), access_expires_at: expires },
        call: (client: AuthGrpcClient) =>
          client.refreshSession({ refreshToken: refresh }, new RequestScope(3000)),
      },
      {
        name: 'завершить сессию',
        state: 'сессия активна',
        method: 'RevokeSession',
        request: { refresh_token: refresh },
        response: {},
        call: (client: AuthGrpcClient) =>
          client.revokeSession({ refreshToken: refresh }, new RequestScope(3000)),
      },
    ]
    for (const item of interactions) {
      const transport = pact
        .addSynchronousInteraction(item.name)
        .given(item.state)
        .usingPlugin({ plugin: 'protobuf', version: '0.8.1' })
        .withPluginContents(
          JSON.stringify({
            'pact:proto': proto,
            'pact:proto-service': `AuthService/${item.method}`,
            'pact:content-type': 'application/protobuf',
            request: item.request,
            response: item.response,
          }),
          'application/grpc',
        )
        .startTransport('grpc', '127.0.0.1')
      const execute = async (port: number) => {
        const client = new AuthGrpcClient('127.0.0.1:' + String(port), 3000)
        try {
          expect(await item.call(client)).toBeDefined()
        } finally {
          client.close()
        }
      }
      if (Object.keys(item.response).length === 0) {
        // Pact JS пытается прочитать пустое protobuf-сообщение до запуска callback.
        // Используем тот же mock-сервер и его проверку, не меняя контракт пустого ответа.
        const native = transport as unknown as {
          port: number
          pact: {
            mockServerMatchedSuccessfully(port: number): boolean
            mockServerMismatches(port: number): unknown
            writePactFileForPluginServer(port: number, path: string, overwrite: boolean): void
            cleanupMockServer(port: number): void
            cleanupPlugins(): void
          }
          cleanupFn(): void
        }
        try {
          await execute(native.port)
          expect(native.pact.mockServerMismatches(native.port)).toEqual([])
          expect(native.pact.mockServerMatchedSuccessfully(native.port)).toBe(true)
          native.pact.writePactFileForPluginServer(native.port, directory, true)
        } finally {
          native.pact.cleanupMockServer(native.port)
          native.pact.cleanupPlugins()
          native.cleanupFn()
        }
      } else await transport.executeTest(async ({ port }) => execute(port))
    }
  })
})
