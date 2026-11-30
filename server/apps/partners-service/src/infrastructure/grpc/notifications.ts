import { readFileSync } from 'node:fs'
import { credentials, type ChannelCredentials } from '@grpc/grpc-js'
import { ClientGrpcProxy } from '@nestjs/microservices'
import { protoPath, PROTO_LOADER_OPTIONS } from '@platform/contracts'
import {
  NotificationChannel,
  type NotificationsServiceClient,
  type SendNotificationRequest,
} from '@platform/contracts/notifications/v1/notifications'
import type { PartnersConfig } from '@platform/config'
import { firstValueFrom, timeout } from 'rxjs'

/** gRPC-клиент удостоверяет Partners сертификатом mTLS. */
export class GrpcNotifications {
  private proxy: ClientGrpcProxy | undefined
  private client: NotificationsServiceClient | undefined
  constructor(
    private readonly config: PartnersConfig,
    private readonly transport?: ChannelCredentials,
  ) {}
  private connect(): NotificationsServiceClient {
    if (this.client) return this.client
    this.proxy = new ClientGrpcProxy({
      url: this.config.notificationsTarget,
      package: 'platform.notifications.v1',
      protoPath: protoPath('notifications/v1/notifications.proto'),
      loader: { ...PROTO_LOADER_OPTIONS, includeDirs: [...PROTO_LOADER_OPTIONS.includeDirs] },
      credentials:
        this.transport ??
        credentials.createSsl(
          readFileSync(this.config.notificationsTls.ca),
          readFileSync(this.config.notificationsTls.key),
          readFileSync(this.config.notificationsTls.cert),
        ),
    })
    this.client = this.proxy.getService<NotificationsServiceClient>('NotificationsService')
    return this.client
  }
  send(id: string, email: string, text: string, expiresAt: Date, retryAttemptId?: string) {
    const millis = expiresAt.getTime()
    const request: SendNotificationRequest = {
      dispatchId: id,
      text,
      email,
      phone: undefined,
      channels: [NotificationChannel.NOTIFICATION_CHANNEL_EMAIL],
      expiresAt: { seconds: String(Math.floor(millis / 1000)), nanos: (millis % 1000) * 1_000_000 },
      retryAttemptIds: retryAttemptId ? [retryAttemptId] : [],
    }
    return firstValueFrom(
      this.connect().sendNotification(request).pipe(timeout(this.config.notificationsTimeoutMs)),
    )
  }
  close(): void {
    this.proxy?.close()
  }
}
