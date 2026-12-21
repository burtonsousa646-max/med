import { fileURLToPath } from 'node:url'
import { CampaignController } from '../campaigns'
import {
  MY_CAMPAIGNS_SECTION,
  ORGANIZATION_SECTION,
  STAFF_TEAM_SECTION,
} from '../auth/feature-flags.ts'
import { AuthController } from '../auth/controller.ts'
import { PlatformFeatureFlagsController } from '../feature-flags.ts'
import { PartnersController } from '../partners/controller.ts'
import { createSuggestionsController } from '../suggestions'
import type { AppDefinition, OperationBinding } from './registry.types.ts'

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
            ['listOrganizationSalesPoints', 'GET', '/v1/partners/sales-points'],
            ['createSalesPoint', 'POST', '/v1/partners/sales-points'],
            ['updateSalesPoint', 'PUT', '/v1/partners/sales-points/{salesPointId}'],
          ] as const
        ).map<OperationBinding>(([operationId, method, path]) => ({
          operationId,
          method,
          path,
          handler: operationId,
          controller: PartnersController,
          userActivity: method !== 'GET',
          access: {
            section: 'organization',
            sectionPermission: 'organization.access',
            actionPermissions: method === 'GET' ? [] : ['organization.points.manage'],
            flag: ORGANIZATION_SECTION,
          },
        })),
        {
          operationId: 'listCampaignSalesPoints',
          method: 'GET',
          path: '/v1/campaign/sales-points',
          handler: 'listCampaignSalesPoints',
          controller: PartnersController,
          userActivity: false,
          access: {
            section: 'my-campaigns',
            sectionPermission: 'my-campaigns.access',
            actionPermissions: ['campaigns.edit'],
            flag: MY_CAMPAIGNS_SECTION,
          },
        },
        ...(
          [
            ['createCampaignDraft', 'POST', '/v1/campaign/drafts', 'campaigns.create'],
            ['listCampaigns', 'GET', '/v1/campaign/drafts', 'campaigns.read'],
            ['getCampaignDraft', 'GET', '/v1/campaign/drafts/{draftId}', 'campaigns.read'],
            [
              'bindCampaignOrganization',
              'POST',
              '/v1/campaign/drafts/{draftId}/bind-organization',
              'campaigns.edit',
            ],
            ['submitCampaign', 'POST', '/v1/campaign/drafts/{draftId}/submit', 'campaigns.submit'],
            [
              'approveCampaign',
              'POST',
              '/v1/campaign/drafts/{draftId}/approve',
              'campaigns.approve',
            ],
            ['rejectCampaign', 'POST', '/v1/campaign/drafts/{draftId}/reject', 'campaigns.approve'],
            ['saveCampaignDraft', 'PUT', '/v1/campaign/drafts/{draftId}', 'campaigns.edit'],
            ['deleteCampaignDraft', 'DELETE', '/v1/campaign/drafts/{draftId}', 'campaigns.delete'],
          ] as const
        ).map<OperationBinding>(([operationId, method, path, permission]) => ({
          operationId,
          method,
          path,
          handler: operationId,
          controller: CampaignController,
          userActivity: method !== 'GET',
          access: {
            section: 'my-campaigns',
            sectionPermission: 'my-campaigns.access',
            actionPermissions: [permission],
            flag: MY_CAMPAIGNS_SECTION,
          },
        })),
        ...(
          [
            ['getPartnerAccess', 'GET', '/v1/partners/access', false],
            ['getOwnPartnerProfile', 'GET', '/v1/partners/profile', false],
            ['checkPartnerInvitation', 'GET', '/v1/partners/invitations/{invitationId}', false],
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
          operationId: 'assignEmployeeBranch',
          method: 'PUT',
          path: '/v1/staff/employees/{employeeId}/branch',
          controller: PartnersController,
          handler: 'assignEmployeeBranch',
          userActivity: true,
          access: {
            section: 'staff-team',
            sectionPermission: 'staff-team.access',
            actionPermissions: ['staff.manage'],
            flag: STAFF_TEAM_SECTION,
          },
        },
        {
          operationId: 'registerPartnerOrganization',
          method: 'POST',
          path: '/v1/partners/organizations',
          controller: PartnersController,
          handler: 'registerPartnerOrganization',
          userActivity: true,
          access: {
            section: 'organization',
            sectionPermission: 'organization.access',
            actionPermissions: ['organization.register'],
            flag: ORGANIZATION_SECTION,
          },
        },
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
