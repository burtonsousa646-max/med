import { credentials } from '@grpc/grpc-js'
import type { PartnersConfig } from '@platform/config'
import { GrpcNotifications } from '../src/infrastructure/grpc/notifications.ts'

/** Pact использует локальный insecure-транспорт; рабочее подключение всегда создаётся через mTLS. */
export function contractNotificationsClient(port: number) {
  const config = {
    notificationsTarget: `127.0.0.1:${port}`,
    notificationsTimeoutMs: 3000,
    notificationsTls: { ca: '', cert: '', key: '' },
  } as unknown as PartnersConfig
  return new GrpcNotifications(config, credentials.createInsecure())
}
