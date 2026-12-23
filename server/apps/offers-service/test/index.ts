import { credentials } from '@grpc/grpc-js'
import type { OffersConfig } from '@platform/config'
import { GrpcDirectory } from '../src/infrastructure/grpc'

export { bundle } from './offer-fixture.ts'

/** Только локальный сервер Pact принимает запрос без клиентского сертификата. */
export function pactDirectory(port: number) {
  return new GrpcDirectory(
    { target: '127.0.0.1:' + String(port), timeoutMs: 3000, ca: '', cert: '', key: '' },
    { event: () => undefined },
    credentials.createInsecure(),
  )
}

/** Создаёт тот же адаптер, что и модуль Offers, с настоящим защищённым каналом. */
export function secureDirectory(config: OffersConfig['salesPoints']) {
  return new GrpcDirectory(config, { event: () => undefined })
}
