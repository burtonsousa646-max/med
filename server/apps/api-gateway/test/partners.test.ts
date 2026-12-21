import type { Request } from 'express'
import { RequestContexts } from '../src/context.ts'
import { GatewayError } from '../src/errors.ts'
import { Controller, Get, Inject, Param, Req } from '@nestjs/common'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { join, resolve } from 'node:path'
import {
  DraftStatus,
  ProfileField,
} from '@platform/contracts/campaign-launcher/v1/campaign_launcher'
import { Metadata, status } from '@grpc/grpc-js'
import { FeatureFlagsClient, type InMemoryFeatureFlags } from '@platform/feature-flags'
import { readGatewayConfig } from '@platform/config'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { LauncherGrpcClient } from '../src/campaigns/index.ts'
import { createGateway } from '../src/app.ts'
import {
  MY_CAMPAIGNS_SECTION,
  ORGANIZATION_SECTION,
  STATS_SECTION,
  STAFF_TEAM_SECTION,
  STAFF_CAMPAIGNS_SECTION,
} from '../src/auth/feature-flags.ts'
import { AuthGrpcClient } from '../src/auth/client.ts'
import { AUTH_ORIGINS } from '../src/auth/controller.ts'
import { VisitorCookies } from '../src/auth/cookies.ts'
import { EmailRateLimiter } from '../src/auth/limiter.ts'
import { AuthPolicy } from '../src/auth/policy.ts'
import { ClientIdentityResolver } from '../src/client-identity/index.ts'
import { SuggestionGrpcClient } from '../src/clients/suggestion/index.ts'
import { createAppRegistry } from '../src/openapi/index.ts'
import { PartnersGrpcClient } from '../src/partners/client.ts'

const userId = '018f4ca0-f068-7762-8a00-000000000002'
const invitationId = '018f4ca0-f068-7762-8a00-000000000003'
const identity = { userId, verifiedEmail: 'verified@example.test' }
const auth = { validateSession: vi.fn().mockResolvedValue(identity) }
const launcherCall = vi.fn()
const partners = {
  listOrganizationSalesPoints: vi.fn(),
  listCampaignSalesPoints: vi.fn(),
  createSalesPoint: vi.fn(),
  updateSalesPoint: vi.fn(),
  resolveCampaignOrganization: vi.fn(),
  getUserAccess: vi.fn().mockResolvedValue({ roleCode: 'partner-employee', permissions: [] }),
  assignEmployeeBranch: vi.fn(),
  getUserProfile: vi.fn().mockResolvedValue({ profile: { userId, canInvite: false } }),
  createInvitation: vi.fn().mockResolvedValue({
    invitation: { invitationId, expiresAt: { seconds: '1800000000', nanos: 0 } },
  }),
  createRoleInvitation: vi.fn().mockResolvedValue({
    invitation: { invitationId, expiresAt: { seconds: '1800000000', nanos: 0 } },
  }),
  checkInvitation: vi.fn().mockResolvedValue({
    invitation: { invitationId, expiresAt: { seconds: '1800000000', nanos: 123000000 } },
  }),
  acceptInvitation: vi.fn().mockResolvedValue({}),
  revokeInvitation: vi.fn().mockResolvedValue({}),
}
let gateway: Awaited<ReturnType<typeof createGateway>> | undefined
let base: string
let folder: string
const fixtureBranch = '018f4ca0-f068-7762-8a00-000000000015'
const sectionHandler = vi.fn(() => ({ ok: true }))

@Controller('/api')
class SectionFixtureController {
  constructor(@Inject(RequestContexts) private readonly contexts: RequestContexts) {}

  @Get('/v1/test-staff/:id')
  readStaff(@Req() req: Request, @Param('id') id: string) {
    const scope = this.contexts.staff(req)
    if (id !== 'item' || (scope.kind === 'branch' && scope.branchId !== fixtureBranch))
      throw new GatewayError(404)
    return { ok: true }
  }

  @Get('/v1/test-section')
  readSection() {
    return sectionHandler()
  }
}
const headers = {
  'content-type': 'application/json',
  origin: 'https://example.test',
  cookie: 'access_token=token',
}
beforeAll(async () => {
  const config = readGatewayConfig({
    UNLEASH_URL: 'http://127.0.0.1:1/api',
    UNLEASH_API_TOKEN: 'test',
    LOG_LEVEL: 'error',
  })
  const [platform] = createAppRegistry(pathToFileURL(resolve('dist/openapi') + '/'))
  if (!platform) throw new Error('Контракт Gateway отсутствует')
  const document = JSON.parse(await readFile(platform.documentFile, 'utf8')) as {
    paths: Record<string, unknown>
  }
  const testSection = {
    get: {
      operationId: 'readSection',
      security: [{ Access: [] }],
      responses: {
        '200': {
          description: 'Операция выполнена',
          content: {
            'application/json': {
              schema: { type: 'object', properties: { ok: { type: 'boolean' } } },
            },
          },
        },
        '401': { $ref: '#/components/responses/Unauthorized' },
        '403': {
          description: 'Доступ запрещён',
          content: {
            'application/json': {
              schema: {
                oneOf: [
                  { $ref: '#/components/schemas/SectionAccessDenied' },
                  { $ref: '#/components/schemas/OperationAccessDenied' },
                ],
              },
            },
          },
        },
        '503': { $ref: '#/components/responses/Unavailable' },
      },
    },
  }
  document.paths['/v1/test-section'] = testSection
  document.paths['/v1/test-staff/{id}'] = {
    get: {
      ...testSection.get,
      operationId: 'readStaff',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: {
        ...testSection.get.responses,
        '404': { $ref: '#/components/responses/NotFound' },
      },
    },
  }
  folder = await mkdtemp(join(tmpdir(), 'med-section-test-'))
  const documentFile = join(folder, 'platform.json')
  await writeFile(documentFile, JSON.stringify(document))
  gateway = await createGateway({
    config,
    apps: [
      {
        ...platform,
        documentFile,
        operations: [
          ...platform.operations,
          {
            operationId: 'readStaff',
            method: 'GET',
            path: '/v1/test-staff/{id}',
            controller: SectionFixtureController,
            handler: 'readStaff',
            userActivity: false,
            access: {
              section: 'staff-campaigns',
              sectionPermission: 'staff-campaigns.access',
              flag: STAFF_CAMPAIGNS_SECTION,
            },
          },
          {
            operationId: 'readSection',
            method: 'GET',
            path: '/v1/test-section',
            controller: SectionFixtureController,
            handler: 'readSection',
            userActivity: false,
            access: {
              section: 'stats',
              sectionPermission: 'stats.access',
              actionPermissions: ['stats.read'],
              flag: STATS_SECTION,
            },
          },
        ],
      },
    ],
    authPolicy: new AuthPolicy(auth as unknown as AuthGrpcClient, ['https://example.test']),
    testFlags: {
      [STAFF_CAMPAIGNS_SECTION]: true,
      [STAFF_TEAM_SECTION]: true,
      [STATS_SECTION]: true,
      [ORGANIZATION_SECTION]: true,
    },
    validateResponses: true,
    beforeRequest: () => Promise.resolve(),
    providers: [
      {
        provide: LauncherGrpcClient,
        useValue: {
          decideCampaign: launcherCall,
          bindOrganization: launcherCall,
          createDraft: launcherCall,
          getDraft: launcherCall,
          listCampaigns: launcherCall,
          saveDraft: launcherCall,
          deleteDraft: launcherCall,
        },
      },
      { provide: PartnersGrpcClient, useValue: partners },
      { provide: AuthGrpcClient, useValue: auth },
      { provide: SuggestionGrpcClient, useValue: {} },
      { provide: EmailRateLimiter, useValue: {} },
      { provide: VisitorCookies, useValue: {} },
      { provide: ClientIdentityResolver, useValue: {} },
      { provide: AUTH_ORIGINS, useValue: [] },
    ],
  })
  await gateway.app.listen(0, '127.0.0.1')
  gateway.health.markReady()
  base = await gateway.app.getUrl()
})
beforeEach(() => {
  vi.clearAllMocks()
})
afterAll(async () => {
  await gateway?.close()
  if (folder) await rm(folder, { recursive: true, force: true })
})
describe('010/T2: чтение прав кабинета', () => {
  const path = '/api/v1/partners/access'

  it('отклоняет анонимный запрос до вызова Partners', async () => {
    expect((await fetch(base + path)).status).toBe(401)
    expect(partners.getUserAccess).not.toHaveBeenCalled()
  })

  it('R4.1 и R5.4: читает права пользователя из сессии без кеша', async () => {
    partners.getUserAccess.mockResolvedValueOnce({
      roleCode: 'partner-employee',
      permissions: ['campaigns.section.access'],
    })
    const initial = await fetch(base + path, { headers })
    expect(initial.status).toBe(200)
    expect(initial.headers.get('cache-control')).toBe('no-store')
    expect(await initial.json()).toEqual({
      role: 'partner-employee',
      permissions: ['campaigns.section.access'],
    })
    const updated = await fetch(base + path, { headers })
    expect(updated.status).toBe(200)
    expect(await updated.json()).toEqual({ role: 'partner-employee', permissions: [] })
    expect(auth.validateSession).toHaveBeenCalledWith(
      { accessToken: 'token', userActivity: false },
      expect.anything(),
    )
    expect(partners.getUserAccess).toHaveBeenCalledTimes(2)
    expect(partners.getUserAccess).toHaveBeenCalledWith({ userId }, expect.anything())
  })

  it('возвращает временную ошибку, если Partners не подтвердил права', async () => {
    partners.getUserAccess.mockRejectedValueOnce(new Error('private'))
    const response = await fetch(base + path, { headers })
    expect(response.status).toBe(503)
    expect(await response.text()).not.toContain('private')
  })
})
describe('010/T3: допуск до обработчика Gateway', () => {
  const sectionPath = '/api/v1/test-section'
  it('не проверяет права без сессии и не вызывает обработчик', async () => {
    const response = await fetch(base + sectionPath)
    expect(response.status).toBe(401)
    expect(partners.getUserAccess).not.toHaveBeenCalled()
    expect(sectionHandler).not.toHaveBeenCalled()
  })

  it('различает запрет раздела и операции, проверяет отзыв на следующем запросе', async () => {
    partners.getUserAccess
      .mockResolvedValueOnce({
        roleCode: 'partner-employee',
        permissions: ['stats.access', 'stats.read'],
      })
      .mockResolvedValueOnce({ roleCode: 'partner-employee', permissions: ['stats.access'] })
      .mockResolvedValueOnce({ roleCode: 'partner-employee', permissions: ['stats.read'] })
    expect((await fetch(base + sectionPath, { headers })).status).toBe(200)
    const action = await fetch(base + sectionPath, { headers })
    expect(action.status).toBe(403)
    expect(await action.json()).toMatchObject({ code: 'operation_access_denied' })
    const section = await fetch(base + sectionPath, { headers })
    expect(section.status).toBe(403)
    expect(await section.json()).toMatchObject({
      code: 'section_access_denied',
      details: { section: 'stats' },
    })
    expect(sectionHandler).toHaveBeenCalledTimes(1)
    expect(partners.getUserAccess).toHaveBeenLastCalledWith({ userId }, expect.anything())
  })

  it('закрывает доступ до обработчика при недоступности Partners', async () => {
    partners.getUserAccess.mockRejectedValueOnce(new Error('private'))
    const response = await fetch(base + sectionPath, { headers })
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ code: 'service_unavailable' })
    expect(sectionHandler).not.toHaveBeenCalled()
  })
})
describe('010/T5, R1.6 — чтение приглашения', () => {
  const path = '/api/v1/partners/invitations/' + invitationId

  it('берёт пользователя и адрес из Auth без проверки прав раздела и продления сессии', async () => {
    const result = await fetch(base + path, { headers: { cookie: headers.cookie } })
    expect(result.status).toBe(200)
    expect(result.headers.get('cache-control')).toBe('no-store')
    expect(await result.json()).toEqual({ invitationId, expiresAt: '2027-01-15T08:00:00.123Z' })
    expect(auth.validateSession).toHaveBeenCalledWith(
      { accessToken: 'token', userActivity: false },
      expect.anything(),
    )
    expect(partners.checkInvitation).toHaveBeenCalledWith(
      { userId, verifiedEmail: identity.verifiedEmail, invitationId },
      expect.anything(),
    )
    expect(partners.getUserAccess).not.toHaveBeenCalled()
    expect(partners.acceptInvitation).not.toHaveBeenCalled()
  })

  it('отсекает гостя, подмену личности и некорректный UUID до обращения в Partners', async () => {
    expect((await fetch(base + path)).status).toBe(401)
    for (const url of [
      path + '?verifiedEmail=other@example.test',
      path + '?userId=' + userId,
      '/api/v1/partners/invitations/invalid',
    ]) {
      expect((await fetch(base + url, { headers })).status).toBe(400)
    }
    expect(partners.checkInvitation).not.toHaveBeenCalled()
  })

  it.each([
    [status.NOT_FOUND, 404, 'not_found'],
    [status.ABORTED, 409, 'conflict'],
    [status.UNAVAILABLE, 503, 'service_unavailable'],
  ] as const)('скрывает внутренние данные при gRPC-коде %i', async (code, http, machineCode) => {
    partners.checkInvitation.mockRejectedValueOnce({ code, details: identity.verifiedEmail })
    const response = await fetch(base + path, { headers })
    expect(response.status).toBe(http)
    const body: unknown = await response.json()
    expect(body).toMatchObject({ code: machineCode })
    expect(JSON.stringify(body)).not.toContain(identity.verifiedEmail)
    expect(partners.acceptInvitation).not.toHaveBeenCalled()
  })

  it('не выдаёт квитанцию с чужим UUID', async () => {
    partners.checkInvitation.mockResolvedValueOnce({
      invitation: { invitationId: userId, expiresAt: { seconds: '1800000000', nanos: 0 } },
    })
    expect((await fetch(base + path, { headers })).status).toBe(503)
  })
})

describe('006/T4: профиль и приглашения', () => {
  it('не продлевает сессию при чтении профиля и использует пользователя из Auth', async () => {
    const response = await fetch(base + '/api/v1/partners/profile', { headers })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ userId, canInvite: false })
    expect(auth.validateSession).toHaveBeenCalledWith(
      { accessToken: 'token', userActivity: false },
      expect.anything(),
    )
    expect(partners.getUserProfile).toHaveBeenCalledWith({ userId }, expect.anything())
  })
  it('передаёт идентичность и UUID в команды приглашения и учитывает активность', async () => {
    const path = base + '/api/v1/partners/invitations/' + invitationId
    const created = await fetch(path, {
      method: 'POST',
      headers,
      body: JSON.stringify({ recipientEmail: 'other@example.test' }),
    })
    expect(created.status).toBe(201)
    expect(await created.json()).toEqual({ invitationId, expiresAt: '2027-01-15T08:00:00.000Z' })
    expect(partners.createInvitation).toHaveBeenCalledWith(
      { actorUserId: userId, recipientEmail: 'other@example.test', idempotencyKey: invitationId },
      expect.anything(),
    )
    expect(
      (
        await fetch(path, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ status: 'accepted' }),
        })
      ).status,
    ).toBe(204)
    expect(partners.acceptInvitation).toHaveBeenCalledWith(
      { actorUserId: userId, verifiedEmail: identity.verifiedEmail, invitationId },
      expect.anything(),
    )
    expect((await fetch(path, { method: 'DELETE', headers })).status).toBe(204)
    expect(partners.revokeInvitation).toHaveBeenCalledWith(
      { actorUserId: userId, invitationId },
      expect.anything(),
    )
    expect(auth.validateSession).toHaveBeenCalledTimes(3)
    for (const [request] of auth.validateSession.mock.calls as [{ userActivity: boolean }][]) {
      expect(request.userActivity).toBe(true)
    }
  })
  it('скрывает чужое приглашение и не раскрывает детали ошибки', async () => {
    partners.acceptInvitation.mockRejectedValueOnce(
      Object.assign(new Error('private'), { code: status.NOT_FOUND }),
    )
    const response = await fetch(base + '/api/v1/partners/invitations/' + invitationId, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'accepted' }),
    })
    expect(response.status).toBe(404)
    expect(await response.text()).not.toContain('private')
  })
  it('возвращает предусмотренный контрактом отказ при отсутствии профиля создателя', async () => {
    partners.createInvitation.mockRejectedValueOnce(
      Object.assign(new Error('private'), { code: status.NOT_FOUND }),
    )
    const response = await fetch(base + '/api/v1/partners/invitations/' + invitationId, {
      method: 'POST',
      headers,
      body: JSON.stringify({ recipientEmail: 'other@example.test' }),
    })
    expect(response.status).toBe(503)
    expect(await response.text()).not.toContain('private')
  })
  it('отклоняет неверный Origin и недействительную сессию до вызова Partners', async () => {
    const path = base + '/api/v1/partners/invitations/' + invitationId
    expect(
      (
        await fetch(path, {
          method: 'DELETE',
          headers: { ...headers, origin: 'https://evil.test' },
        })
      ).status,
    ).toBe(403)
    expect(partners.revokeInvitation).not.toHaveBeenCalled()
    auth.validateSession.mockRejectedValueOnce(
      Object.assign(new Error('invalid'), { code: status.UNAUTHENTICATED }),
    )
    expect((await fetch(path, { method: 'DELETE', headers })).status).toBe(401)
    expect(partners.revokeInvitation).not.toHaveBeenCalled()
  })
})

describe('006/T11 — приглашение с выбором роли', () => {
  const path = '/api/v2/partners/invitations/' + invitationId
  const recipientEmail = 'other@example.test'
  const request = { recipientEmail, roleCode: 'partner-employee' }
  const granted = {
    roleCode: 'partner-manager',
    permissions: ['organization.access', 'organization.invite'],
  }

  /** Отправляет команду в настоящий HTTP-обработчик через валидатор рабочего контракта. */
  function invite(body: unknown, url = path, requestHeaders: Record<string, string> = headers) {
    return fetch(base + url, {
      method: 'POST',
      headers: requestHeaders,
      body: JSON.stringify(body),
    })
  }

  it.each(['partner-employee', 'partner-manager'])(
    'R4.2 — передаёт %s, ключ из пути и отправителя из сессии',
    async (roleCode) => {
      partners.getUserAccess.mockResolvedValueOnce(granted)
      const response = await invite({ recipientEmail, roleCode })
      expect(response.status).toBe(201)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(await response.json()).toEqual({ invitationId, expiresAt: '2027-01-15T08:00:00.000Z' })
      expect(auth.validateSession).toHaveBeenCalledWith(
        { accessToken: 'token', userActivity: true },
        expect.anything(),
      )
      expect(partners.getUserAccess).toHaveBeenCalledWith({ userId }, expect.anything())
      expect(partners.createRoleInvitation).toHaveBeenCalledExactlyOnceWith(
        { actorUserId: userId, recipientEmail, roleCode, idempotencyKey: invitationId },
        expect.anything(),
      )
      expect(partners.createInvitation).not.toHaveBeenCalled()
    },
  )

  it('R4.8 — отклоняет пропуск роли, роли платформы, подмену личности, неверный адрес и UUID', async () => {
    for (const body of [
      { recipientEmail },
      { ...request, roleCode: 'platform-manager-employee' },
      { ...request, roleCode: 'platform-branch-employee' },
      { ...request, actorUserId: userId },
      { ...request, recipientEmail: 'invalid' },
    ]) {
      expect((await invite(body)).status).toBe(400)
    }
    expect((await invite(request, '/api/v2/partners/invitations/not-a-uuid')).status).toBe(400)
    expect(partners.createRoleInvitation).not.toHaveBeenCalled()
    expect(partners.createInvitation).not.toHaveBeenCalled()
  })

  it('R4.2 — проверяет сессию и Origin до обращения к Partners', async () => {
    expect((await invite(request, path, { ...headers, cookie: '' })).status).toBe(401)
    expect((await invite(request, path, { ...headers, origin: 'https://other.test' })).status).toBe(
      403,
    )
    expect(partners.getUserAccess).not.toHaveBeenCalled()
    expect(partners.createRoleInvitation).not.toHaveBeenCalled()
  })

  it('R4.2 — требует оба права и включённый флаг организации', async () => {
    const flags = gateway!.app.get<InMemoryFeatureFlags>(FeatureFlagsClient)
    for (const permission of granted.permissions) {
      partners.getUserAccess.mockResolvedValueOnce({ ...granted, permissions: [permission] })
      expect((await invite(request)).status).toBe(403)
    }
    flags.set(ORGANIZATION_SECTION, false)
    try {
      partners.getUserAccess.mockResolvedValueOnce(granted)
      expect((await invite(request)).status).toBe(403)
      expect(partners.createRoleInvitation).not.toHaveBeenCalled()
    } finally {
      flags.set(ORGANIZATION_SECTION, true)
    }
  })

  it('R4.6, R4.9 — конфликт повтора и отказ Partners не приводят к отправке без роли', async () => {
    for (const [code, http] of [
      [status.ABORTED, 409],
      [status.PERMISSION_DENIED, 403],
      [status.UNAVAILABLE, 503],
    ]) {
      partners.getUserAccess.mockResolvedValueOnce(granted)
      partners.createRoleInvitation.mockRejectedValueOnce(
        Object.assign(new Error('private'), { code }),
      )
      const response = await invite(request)
      expect(response.status).toBe(http)
      expect(await response.text()).not.toContain('private')
    }
    expect(partners.createRoleInvitation).toHaveBeenCalledTimes(3)
    expect(partners.createInvitation).not.toHaveBeenCalled()
  })

  it('R4.2 — отклоняет квитанцию с другим ключом', async () => {
    partners.getUserAccess.mockResolvedValueOnce(granted)
    partners.createRoleInvitation.mockResolvedValueOnce({
      invitation: { invitationId: userId, expiresAt: { seconds: '1800000000', nanos: 0 } },
    })
    expect((await invite(request)).status).toBe(503)
  })
})

describe('004/T5 — доступность раздела кампаний', () => {
  const path = '/api/v1/campaign/drafts'
  const item = path + '/' + invitationId
  const proposal = { title: 'Акция' }
  const requests = [
    ['GET', path],
    ['POST', path, { proposal }],
    ['GET', item],
    ['PUT', item, { revision: 1, business: {}, proposal }],
    ['POST', item + '/bind-organization', { inn: '0123456789', revision: 1 }],
    ['POST', item + '/submit', { revision: 1 }],
    ['POST', item + '/approve', { revision: 1 }],
    ['POST', item + '/reject', { revision: 1, reason: 'Причина' }],
    ['DELETE', item + '?revision=1'],
  ] as const

  it('R2.4 — выключенный раздел закрывает все операции даже при наличии прав', async () => {
    const flags = gateway!.app.get<InMemoryFeatureFlags>(FeatureFlagsClient)
    flags.set(MY_CAMPAIGNS_SECTION, false)
    for (const [method, url, body] of requests) {
      partners.getUserAccess.mockResolvedValueOnce({
        roleCode: 'partner-manager',
        permissions: [
          'my-campaigns.access',
          'campaigns.create',
          'campaigns.read',
          'campaigns.edit',
          'campaigns.delete',
          'campaigns.submit',
          'campaigns.approve',
        ],
      })
      const result = await fetch(base + url, {
        method,
        headers: { ...headers, 'Idempotency-Key': invitationId },
        ...(body && { body: JSON.stringify(body) }),
      })
      expect(result.status).toBe(403)
      expect(await result.json()).toMatchObject({ details: { section: 'my-campaigns' } })
    }
  })

  it('R2.1 — параметры владельца и гостевые пути не принимаются', async () => {
    for (const extra of [
      { owner: { visitorId: userId } },
      { organizationId: userId },
      { profile: { phone: '7' } },
    ]) {
      const response = await fetch(base + path, {
        method: 'POST',
        headers: { ...headers, 'Idempotency-Key': invitationId },
        body: JSON.stringify({ proposal, ...extra }),
      })
      expect(response.status).toBe(400)
    }
    expect((await fetch(base + path + '/current/business', { headers })).status).toBe(404)
    expect(partners.getUserAccess).not.toHaveBeenCalled()
  })
})

describe('010/T15 — назначение филиала', () => {
  const employeeId = '018f4ca0-f068-7762-8a00-000000000004'
  const branchId = '018f4ca0-f068-7762-8a00-000000000005'
  const idempotencyKey = '018f4ca0-f068-7762-8a00-000000000006'
  const path = '/api/v1/staff/employees/' + employeeId + '/branch'
  const manager = {
    roleCode: 'platform-manager-employee',
    permissions: ['staff-team.access', 'staff.manage'],
  }
  const options = {
    method: 'PUT',
    headers: { ...headers, 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({ branchId, expectedRevision: 1 }),
  }

  it('передаёт менеджера из сессии, ключ и версию без изменений при повторе', async () => {
    const receipt = { branchId, revision: 2 }
    for (let i = 0; i < 2; i++) {
      partners.getUserAccess.mockResolvedValueOnce(manager)
      partners.assignEmployeeBranch.mockResolvedValueOnce(receipt)
      const response = await fetch(base + path, options)
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(await response.json()).toEqual(receipt)
      expect(partners.assignEmployeeBranch).toHaveBeenLastCalledWith(
        {
          actorUserId: userId,
          employeeId,
          branchId,
          expectedRevision: 1,
          idempotencyKey,
        },
        expect.anything(),
      )
    }
    expect(auth.validateSession).toHaveBeenCalledWith(
      { accessToken: 'token', userActivity: true },
      expect.anything(),
    )
    expect(partners.getUserAccess).toHaveBeenCalledTimes(2)
    expect(partners.assignEmployeeBranch).toHaveBeenCalledTimes(2)
  })

  it('отсекает гостя, подмену менеджера, неверный UUID и запрос без ключа', async () => {
    expect(
      (await fetch(base + path, { ...options, headers: { ...options.headers, cookie: '' } }))
        .status,
    ).toBe(401)
    expect(
      (
        await fetch(base + path, {
          ...options,
          body: JSON.stringify({ actorUserId: userId, branchId, expectedRevision: 0 }),
        })
      ).status,
    ).toBe(400)
    expect((await fetch(base + path.replace(employeeId, 'invalid'), options)).status).toBe(400)
    expect((await fetch(base + path, { ...options, headers })).status).toBe(400)
    expect(partners.assignEmployeeBranch).not.toHaveBeenCalled()
  })

  it('R4.11 — требует роль менеджера, оба права и включённый раздел', async () => {
    for (const access of [
      { ...manager, roleCode: 'platform-branch-employee', branchId },
      { ...manager, permissions: ['staff.manage'] },
      { ...manager, permissions: ['staff-team.access'] },
    ]) {
      partners.getUserAccess.mockResolvedValueOnce(access)
      expect((await fetch(base + path, options)).status).toBe(403)
    }
    const flags = gateway!.app.get<InMemoryFeatureFlags>(FeatureFlagsClient)
    flags.set(STAFF_TEAM_SECTION, false)
    try {
      partners.getUserAccess.mockResolvedValueOnce(manager)
      expect((await fetch(base + path, options)).status).toBe(403)
    } finally {
      flags.set(STAFF_TEAM_SECTION, true)
    }
    expect(partners.assignEmployeeBranch).not.toHaveBeenCalled()
  })

  it.each([
    [status.NOT_FOUND, 404],
    [status.PERMISSION_DENIED, 403],
    [status.ABORTED, 409],
    [status.UNAVAILABLE, 503],
  ] as const)('не раскрывает данные при отказе Partners %i', async (code, http) => {
    partners.getUserAccess.mockResolvedValueOnce(manager)
    partners.assignEmployeeBranch.mockRejectedValueOnce({ code, details: employeeId })
    const response = await fetch(base + path, options)
    expect(response.status).toBe(http)
    expect(await response.text()).not.toContain(employeeId)
  })

  it('отклоняет ответ с чужим филиалом или неверной ревизией', async () => {
    for (const receipt of [
      { branchId: employeeId, revision: 2 },
      { branchId, revision: 1 },
    ]) {
      partners.getUserAccess.mockResolvedValueOnce(manager)
      partners.assignEmployeeBranch.mockResolvedValueOnce(receipt)
      expect((await fetch(base + path, options)).status).toBe(503)
    }
  })
})

it('010/T15 — в той же сессии после перевода прежняя ссылка неотличима от отсутствующей', async () => {
  const employee = { roleCode: 'platform-branch-employee', permissions: ['staff-campaigns.access'] }
  const moved = { ...employee, branchId: '018f4ca0-f068-7762-8a00-000000000016' }
  const read = (id = 'item') => fetch(base + '/api/v1/test-staff/' + id, { headers })
  partners.getUserAccess.mockResolvedValueOnce(employee)
  expect((await read()).status).toBe(403)
  partners.getUserAccess.mockResolvedValueOnce({ ...employee, branchId: fixtureBranch })
  expect((await read()).status).toBe(200)
  partners.getUserAccess.mockResolvedValueOnce(moved).mockResolvedValueOnce(moved)
  const previous = await read()
  const missing = await read('missing')
  expect(previous.status).toBe(404)
  expect(missing.status).toBe(404)
  expect(await previous.json()).toEqual(await missing.json())
  const flags = gateway!.app.get<InMemoryFeatureFlags>(FeatureFlagsClient)
  flags.set(STAFF_CAMPAIGNS_SECTION, false)
  try {
    partners.getUserAccess.mockResolvedValueOnce({ ...employee, branchId: fixtureBranch })
    expect((await read()).status).toBe(403)
  } finally {
    flags.set(STAFF_CAMPAIGNS_SECTION, true)
  }
})

describe('006/T10 — добавление организации без кампании', () => {
  afterEach(() => {
    expect(launcherCall).not.toHaveBeenCalled()
  })
  const path = '/api/v1/partners/organizations'
  const inn = '0123456789'
  const organizationId = '018f4ca0-f068-7762-8a00-000000000007'
  const granted = {
    roleCode: 'partner-manager',
    permissions: ['organization.access', 'organization.register'],
  }
  const register = (body: unknown = { inn }, requestHeaders: Record<string, string> = headers) =>
    fetch(base + path, { method: 'POST', headers: requestHeaders, body: JSON.stringify(body) })

  it.each([inn, '012345678901'])(
    'передаёт только ИНН %s и пользователя из сессии',
    async (value) => {
      const organization = { organizationId, inn: value, customerName: 'Магазин' }
      partners.getUserAccess.mockResolvedValueOnce(granted)
      partners.resolveCampaignOrganization.mockResolvedValueOnce({
        organization: { ...organization, firstRepresentativeId: userId },
      })
      const response = await register({ inn: value })
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(await response.json()).toEqual(organization)
      expect(auth.validateSession).toHaveBeenCalledWith(
        { accessToken: 'token', userActivity: true },
        expect.anything(),
      )
      expect(partners.resolveCampaignOrganization).toHaveBeenCalledExactlyOnceWith(
        { userId, inn: value },
        expect.anything(),
      )
    },
  )

  it('при параллельном допуске возвращает одну организацию, после потери права отклоняет новый POST', async () => {
    const organization = { organizationId, inn }
    for (let i = 0; i < 2; i++) {
      partners.getUserAccess.mockResolvedValueOnce(granted)
      partners.resolveCampaignOrganization.mockResolvedValueOnce({ organization })
    }
    const responses = await Promise.all([register(), register()])
    for (const response of responses) {
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual(organization)
    }
    partners.getUserAccess.mockResolvedValueOnce({
      ...granted,
      permissions: ['organization.access'],
    })
    expect((await register()).status).toBe(403)
    expect(partners.resolveCampaignOrganization).toHaveBeenCalledTimes(2)
  })

  it('отклоняет некорректный ИНН и подмену идентификаторов до регистрации', async () => {
    for (const body of [
      {},
      { inn: 1234567890 },
      { inn: '12345678901' },
      { inn: '123456789x' },
      { inn, userId },
      { inn, organizationId },
    ]) {
      expect((await register(body)).status).toBe(400)
    }
    expect(partners.resolveCampaignOrganization).not.toHaveBeenCalled()
  })

  it('требует сессию, доверенный Origin, право раздела и включённый флаг', async () => {
    expect((await register({ inn }, { ...headers, cookie: '' })).status).toBe(401)
    expect((await register({ inn }, { ...headers, origin: 'https://other.test' })).status).toBe(403)
    partners.getUserAccess.mockResolvedValueOnce({
      ...granted,
      permissions: ['organization.register'],
    })
    expect((await register()).status).toBe(403)
    const flags = gateway!.app.get<InMemoryFeatureFlags>(FeatureFlagsClient)
    flags.set(ORGANIZATION_SECTION, false)
    try {
      partners.getUserAccess.mockResolvedValueOnce(granted)
      expect((await register()).status).toBe(403)
    } finally {
      flags.set(ORGANIZATION_SECTION, true)
    }
    expect(partners.resolveCampaignOrganization).not.toHaveBeenCalled()
  })

  it.each([
    [status.ALREADY_EXISTS, 409, 'invitation_required'],
    [status.ABORTED, 409, 'conflict'],
    [status.UNAVAILABLE, 503, 'service_unavailable'],
  ] as const)('скрывает сведения Partners при ошибке %i', async (code, http, machineCode) => {
    partners.getUserAccess.mockResolvedValueOnce(granted)
    partners.resolveCampaignOrganization.mockRejectedValueOnce({ code, details: organizationId })
    const response = await register()
    expect(response.status).toBe(http)
    const body: unknown = await response.json()
    expect(body).toMatchObject({ code: machineCode })
    expect(JSON.stringify(body)).not.toContain(organizationId)
  })

  it('не подменяет организацию при регистрации другого ИНН в соседней вкладке', async () => {
    partners.getUserAccess.mockResolvedValueOnce(granted)
    partners.resolveCampaignOrganization.mockResolvedValueOnce({
      organization: { organizationId, inn: '9999999999' },
    })
    const response = await register()
    expect(response.status).toBe(409)
    const body: unknown = await response.json()
    expect(body).toMatchObject({ code: 'conflict' })
    expect(JSON.stringify(body)).not.toContain(organizationId)
  })

  it('не подтверждает регистрацию при пустом ответе Partners', async () => {
    partners.getUserAccess.mockResolvedValueOnce(granted)
    partners.resolveCampaignOrganization.mockResolvedValueOnce({})
    expect((await register()).status).toBe(503)
  })
})

describe('004/T10 — привязка личного черновика', () => {
  const draftId = '018f4ca0-f068-7762-8a00-000000004005'
  const organizationId = '018f4ca0-f068-7762-8a00-000000004007'
  const key = '018f4ca0-f068-7762-8a00-000000004006'
  const path = '/api/v1/campaign/drafts/' + draftId + '/bind-organization'
  const requestHeaders = { ...headers, 'Idempotency-Key': key }
  const access = {
    roleCode: 'partner-employee',
    permissions: ['my-campaigns.access', 'campaigns.edit'],
  }
  const body = { inn: '012345678901', revision: 1 }
  const draft = {
    id: draftId,
    authorId: userId,
    organizationId,
    revision: 2,
    status: DraftStatus.DRAFT_STATUS_DRAFT,
    lockedFields: [ProfileField.PROFILE_FIELD_INN],
    business: { inn: body.inn, phone: '', locations: [] },
  }
  const bind = (input: unknown = body, h: Record<string, string> = requestHeaders) =>
    fetch(base + path, { method: 'POST', headers: h, body: JSON.stringify(input) })

  beforeEach(() => {
    gateway!.app.get<InMemoryFeatureFlags>(FeatureFlagsClient).set(MY_CAMPAIGNS_SECTION, true)
  })
  afterEach(() => {
    gateway!.app.get<InMemoryFeatureFlags>(FeatureFlagsClient).set(MY_CAMPAIGNS_SECTION, false)
  })

  it('после сбоя повторяет тот же ключ и возвращает тот же черновик без права регистрации', async () => {
    partners.getUserAccess.mockResolvedValueOnce(access).mockResolvedValueOnce(access)
    launcherCall
      .mockRejectedValueOnce({ code: status.UNAVAILABLE })
      .mockResolvedValueOnce({ draft })
    expect((await bind()).status).toBe(503)
    const response = await bind()
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toMatchObject({
      id: draftId,
      authorId: userId,
      organizationId,
      revision: 2,
      lockedFields: ['inn'],
      business: { inn: body.inn },
    })
    expect(launcherCall).toHaveBeenCalledTimes(2)
    for (const n of [1, 2])
      expect(launcherCall).toHaveBeenNthCalledWith(
        n,
        {
          target: { draftId, owner: { authenticated: { userId, companyId: '' } } },
          idempotencyKey: key,
          ...body,
        },
        expect.anything(),
      )
    expect(auth.validateSession).toHaveBeenCalledWith(
      { accessToken: 'token', userActivity: true },
      expect.anything(),
    )
    expect(partners.resolveCampaignOrganization).not.toHaveBeenCalled()
  })

  it('требует сессию, доверенный Origin и оба права', async () => {
    expect((await bind(body, { ...requestHeaders, cookie: '' })).status).toBe(401)
    expect((await bind(body, { ...requestHeaders, origin: 'https://other.test' })).status).toBe(403)
    for (const permission of access.permissions) {
      partners.getUserAccess.mockResolvedValueOnce({ ...access, permissions: [permission] })
      expect((await bind()).status).toBe(403)
    }
    expect(launcherCall).not.toHaveBeenCalled()
  })

  it('не допускает подмену владельца, неверный ИНН, отсутствие ключа или версии', async () => {
    for (const invalid of [
      { ...body, userId },
      { ...body, organizationId },
      { ...body, inn: '12345678901' },
      { inn: body.inn },
      { ...body, revision: 0 },
    ]) {
      expect((await bind(invalid)).status).toBe(400)
    }
    expect((await bind(body, headers)).status).toBe(400)
    expect(launcherCall).not.toHaveBeenCalled()
  })

  it.each([
    [status.NOT_FOUND, 404, 'not_found'],
    [status.ABORTED, 409, 'conflict'],
    [status.ALREADY_EXISTS, 409, 'invitation_required'],
  ] as const)('скрывает реквизиты при ответе Launcher %i', async (code, http, machineCode) => {
    partners.getUserAccess.mockResolvedValueOnce(access)
    launcherCall.mockRejectedValueOnce({ code, details: organizationId })
    const response = await bind()
    expect(response.status).toBe(http)
    const error: unknown = await response.json()
    expect(error).toMatchObject({ code: machineCode })
    expect(JSON.stringify(error)).not.toContain(organizationId)
  })

  it('не возвращает чужой черновик или неподтверждённую привязку', async () => {
    for (const change of [
      { id: organizationId },
      { authorId: organizationId },
      { organizationId: undefined },
      { business: { inn: '1234567890' } },
    ]) {
      partners.getUserAccess.mockResolvedValueOnce(access)
      launcherCall.mockResolvedValueOnce({ draft: { ...draft, ...change } })
      expect((await bind()).status).toBe(503)
    }
  })
})

it('004/T13 — возвращает только разрешённые поля и коды без данных заявки', async () => {
  const flags = gateway!.app.get<InMemoryFeatureFlags>(FeatureFlagsClient)
  flags.set(MY_CAMPAIGNS_SECTION, true)
  try {
    const metadata = new Metadata()
    metadata.set(
      'campaign-fields-bin',
      Buffer.from(
        JSON.stringify({
          'business.email': 'invalid',
          'business.phone': 'секрет',
          'business.locations.12.salesPointId': 'unavailable',
          'business.locations.секрет.name': 'invalid',
          'business.locations.0.секрет': 'required',
          секрет: 'required',
        }),
      ),
    )
    launcherCall.mockRejectedValueOnce({
      code: status.FAILED_PRECONDITION,
      metadata,
      details: 'секрет',
    })
    partners.getUserAccess.mockResolvedValueOnce({
      roleCode: 'partner-employee',
      permissions: ['my-campaigns.access', 'campaigns.submit'],
    })
    const response = await fetch(base + '/api/v1/campaign/drafts/' + invitationId + '/submit', {
      method: 'POST',
      headers: { ...headers, 'Idempotency-Key': invitationId },
      body: JSON.stringify({ revision: 1 }),
    })
    const data: unknown = await response.json()
    expect(response.status).toBe(422)
    expect(data).toMatchObject({
      details: {
        fields: {
          'business.email': 'invalid',
          'business.locations.12.salesPointId': 'unavailable',
        },
      },
    })
    expect(JSON.stringify(data)).not.toContain('секрет')
  } finally {
    flags.set(MY_CAMPAIGNS_SECTION, false)
  }
})

describe('006/T13 — справочник организации и выбор для кампании', () => {
  const org = '/api/v1/partners/sales-points'
  const campaign = '/api/v1/campaign/sales-points'
  const salesPointId = '018f4ca0-f068-7762-8a00-000000001061'
  const idempotencyKey = '018f4ca0-f068-7762-8a00-000000001062'
  const input = { name: 'Центр', address: 'Москва' }
  const point = { salesPointId, ...input, isActive: true, revision: 1 }
  const update = { ...input, isActive: false, revision: 1 }
  const permissions = ['organization.access', 'my-campaigns.access', 'campaigns.edit']

  /** Устанавливает права отдельно для каждого запроса, независимо от порядка тестов. */
  function access(manager = false, grants = permissions) {
    partners.getUserAccess.mockResolvedValue({
      roleCode: manager ? 'partner-manager' : 'partner-employee',
      permissions: manager ? [...grants, 'organization.points.manage'] : grants,
    })
  }

  /** Подмена через заголовок не должна менять пользователя из сессии. */
  function write(method: 'POST' | 'PUT', body: unknown, key = idempotencyKey) {
    return fetch(base + org + (method === 'PUT' ? '/' + salesPointId : ''), {
      method,
      headers: { ...headers, 'Idempotency-Key': key, 'x-user-id': salesPointId },
      body: JSON.stringify(body),
    })
  }
  beforeEach(() => {
    access()
    gateway!.app.get<InMemoryFeatureFlags>(FeatureFlagsClient).set(MY_CAMPAIGNS_SECTION, true)
    partners.listOrganizationSalesPoints.mockResolvedValue({ items: [point], nextCursor: 'next' })
    partners.listCampaignSalesPoints.mockResolvedValue({ items: [point] })
  })
  afterEach(() => {
    const flags = gateway!.app.get<InMemoryFeatureFlags>(FeatureFlagsClient)
    flags.set(MY_CAMPAIGNS_SECTION, false)
    flags.set(ORGANIZATION_SECTION, true)
    partners.getUserAccess.mockResolvedValue({ roleCode: 'partner-employee', permissions: [] })
  })

  it.each([true, false])(
    'R4.12–14 — независимые флаги и поля списков, менеджер %s',
    async (manager) => {
      access(manager)
      const flags = gateway!.app.get<InMemoryFeatureFlags>(FeatureFlagsClient)
      flags.set(ORGANIZATION_SECTION, false)
      expect((await fetch(base + org, { headers })).status).toBe(403)
      expect(partners.listOrganizationSalesPoints).not.toHaveBeenCalled()
      const choices = await fetch(base + campaign, { headers })
      expect(await choices.json()).toEqual({ items: [{ id: salesPointId, ...input }] })
      expect(partners.listCampaignSalesPoints).toHaveBeenCalledWith(
        { actorUserId: userId, limit: 20 },
        expect.anything(),
      )
      flags.set(ORGANIZATION_SECTION, true)
      flags.set(MY_CAMPAIGNS_SECTION, false)
      expect((await fetch(base + campaign, { headers })).status).toBe(403)
      expect(partners.listCampaignSalesPoints).toHaveBeenCalledTimes(1)
      const page = await fetch(base + org + '?limit=2&cursor=after', { headers })
      expect(await page.json()).toEqual({
        items: [{ id: salesPointId, ...input, isActive: true, revision: 1 }],
        nextCursor: 'next',
      })
      expect(partners.listOrganizationSalesPoints).toHaveBeenCalledWith(
        { actorUserId: userId, limit: 2, cursor: 'after' },
        expect.anything(),
      )
    },
  )

  it('R5.11 — сессия и права проверяются до вызова операций точек', async () => {
    expect((await fetch(base + org)).status).toBe(401)
    expect(partners.getUserAccess).not.toHaveBeenCalled()
    expect((await write('POST', input)).status).toBe(403)
    expect((await write('PUT', update)).status).toBe(403)
    access(false, ['my-campaigns.access'])
    expect((await fetch(base + campaign, { headers })).status).toBe(403)
    access(true)
    gateway!.app.get<InMemoryFeatureFlags>(FeatureFlagsClient).set(ORGANIZATION_SECTION, false)
    expect((await write('POST', input)).status).toBe(403)
    expect(partners.createSalesPoint).not.toHaveBeenCalled()
    expect(partners.updateSalesPoint).not.toHaveBeenCalled()
    expect(partners.listCampaignSalesPoints).not.toHaveBeenCalled()
  })

  it('R5.6–9 — передаёт исходный ключ повтора, версию и явное отключение', async () => {
    access(true)
    partners.createSalesPoint.mockResolvedValue({ point })
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await write('POST', input)
      expect(response.status).toBe(201)
      expect(await response.json()).toEqual({
        id: salesPointId,
        ...input,
        isActive: true,
        revision: 1,
      })
      expect(partners.createSalesPoint).toHaveBeenNthCalledWith(
        attempt + 1,
        { actorUserId: userId, idempotencyKey, ...input },
        expect.anything(),
      )
    }
    partners.updateSalesPoint.mockResolvedValue({
      point: { ...point, isActive: false, revision: 2 },
    })
    const changeKey = '018f4ca0-f068-7762-8a00-000000001063'
    const changed = await write('PUT', update, changeKey)
    expect(await changed.json()).toEqual({ ...update, id: salesPointId, revision: 2 })
    expect(partners.updateSalesPoint).toHaveBeenCalledWith(
      {
        actorUserId: userId,
        idempotencyKey: changeKey,
        salesPointId,
        ...input,
        isActive: false,
        expectedRevision: 1,
      },
      expect.anything(),
    )
  })

  it('R5.6 — отклоняет подмену, неверные параметры и неполную замену', async () => {
    access(true)
    expect((await write('POST', { ...input, actorUserId: salesPointId })).status).toBe(400)
    expect((await write('POST', input, 'bad')).status).toBe(400)
    expect((await write('PUT', { ...input, revision: 1 })).status).toBe(400)
    expect((await write('PUT', { ...update, revision: 0 })).status).toBe(400)
    expect((await fetch(base + campaign + '?limit=101', { headers })).status).toBe(400)
    expect(partners.createSalesPoint).not.toHaveBeenCalled()
    expect(partners.updateSalesPoint).not.toHaveBeenCalled()
    expect(partners.listCampaignSalesPoints).not.toHaveBeenCalled()
  })
  it.each([
    [status.INVALID_ARGUMENT, 400],
    [status.PERMISSION_DENIED, 403],
    [status.NOT_FOUND, 404],
    [status.ABORTED, 409],
    [status.UNAVAILABLE, 503],
  ] as const)('R5.8–11 — ошибка Partners %i преобразуется в HTTP %i', async (code, http) => {
    access(true)
    partners.updateSalesPoint.mockRejectedValueOnce({ code, details: 'internal-details' })
    const response = await write('PUT', update)
    expect(response.status).toBe(http)
    expect(await response.text()).not.toContain('internal-details')
  })
})
