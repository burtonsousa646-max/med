import { fileURLToPath } from 'node:url'
import { ORGANIZATION_SECTION } from '../auth/feature-flags.ts'
import { AuthController } from '../auth/controller.ts'
import { PlatformFeatureFlagsController } from '../feature-flags.ts'
import { PartnersController } from '../partners/controller.ts'
import { createSuggestionsController } from '../suggestions'
import type { AppDefinition } from './registry.types.ts'

/** Создаёт реестр приложений по упакованным контрактам OpenAPI. */
export function createAppRegistry(
  folder: URL = new URL('./', import.meta.url),
): readonly AppDefinition[] {
  const suggestions = createSuggestionsController('platform')
  const operations = [
    ['parties', 'suggestParties'],
    ['addresses', 'suggestAddresses'],
    ['banks', 'suggestBanks'],
    ['emails', 'suggestEmails'],
  ].map(([kind, handler]) => ({
    operationId: handler ?? '',
    method: 'POST',
    rateLimit: true,
    access: 'public' as const,
    path: `/v1/suggestions/${kind ?? ''}`,
    controller: suggestions,
    handler: handler ?? '',
  }))
  return [
    {
      id: 'platform',
      prefix: '/api',
      documentFile: fileURLToPath(new URL('platform.json', folder)),
      operations: [
        ...operations,
        ...(
          [
            ['getPartnerAccess', 'GET', '/v1/partners/access', false],
            ['getOwnPartnerProfile', 'GET', '/v1/partners/profile', false],
            ['createPartnerInvitation', 'POST', '/v1/partners/invitations/{invitationId}', true],
            ['acceptPartnerInvitation', 'PATCH', '/v1/partners/invitations/{invitationId}', true],
            ['revokePartnerInvitation', 'DELETE', '/v1/partners/invitations/{invitationId}', true],
          ] as const
        ).map(([operationId, method, path, userActivity]) => ({
          operationId,
          method,
          path,
          userActivity,
          access: 'session' as const,
          controller: PartnersController,
          handler: operationId,
        })),
        {
          operationId: 'createRoleInvitation',
          method: 'POST',
          path: '/v2/partners/invitations/{invitationId}',
          controller: PartnersController,
          handler: 'createRoleInvitation',
          userActivity: true,
          access: {
            section: 'organization',
            sectionPermission: 'organization.access',
            actionPermissions: ['organization.invite'],
            flag: ORGANIZATION_SECTION,
          },
        },
        {
          operationId: 'authenticateByEmail',
          access: 'public',
          method: 'POST',
          path: '/v1/auth/email',
          controller: AuthController,
          handler: 'authenticateByEmail',
        },
        {
          operationId: 'refreshSession',
          access: 'refresh',
          method: 'POST',
          path: '/v1/auth/sessions/refresh',
          controller: AuthController,
          handler: 'refreshSession',
        },
        {
          operationId: 'endSession',
          access: 'refresh',
          method: 'DELETE',
          path: '/v1/auth/sessions',
          controller: AuthController,
          handler: 'endSession',
        },
        {
          operationId: 'getFeatureFlags',
          access: 'public',
          method: 'GET',
          path: '/v1/feature-flags/{web-app}',
          controller: PlatformFeatureFlagsController,
          handler: 'getFeatureFlags',
        },
      ],
    },
  ]
}

// Базовая фабрика остаётся пригодной для проверки пустого реестра; приложения подключает main.
export const APP_REGISTRY: readonly AppDefinition[] = Object.freeze([])
