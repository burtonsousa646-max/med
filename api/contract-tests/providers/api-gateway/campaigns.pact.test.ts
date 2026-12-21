import { fileURLToPath } from 'node:url'
import { Verifier } from '@pact-foundation/pact'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import {
  AuthGrpcClient,
  AUTH_ORIGINS,
  EmailRateLimiter,
  VisitorCookies,
} from '@server/apps/api-gateway/src/auth'
import { AuthPolicy } from '@server/apps/api-gateway/src/auth/policy'
import {
  MY_CAMPAIGNS_SECTION,
  ORGANIZATION_SECTION,
  STATS_SECTION,
} from '@server/apps/api-gateway/src/auth/feature-flags'
import { PartnersGrpcClient } from '@server/apps/api-gateway/src/partners'
import { LauncherGrpcClient } from '@server/apps/api-gateway/src/campaigns'
import {
  createGateway,
  createAppRegistry,
  readGatewayConfig,
  ClientIdentityResolver,
  SuggestionGrpcClient,
} from './dependencies'

const userId = '018f4ca0-f068-7762-8a00-000000000002'
const id = '018f4ca0-f068-7762-8a00-000000004005'
const key = '018f4ca0-f068-7762-8a00-000000004006'
const origin = 'https://example.test'
const cookie = 'access_token=test; refresh_token=test'
const path = '/api/v1/campaign/drafts'
const headers = { origin, cookie, 'Content-Type': 'application/json', 'Idempotency-Key': key }
const draft = {
  id,
  authorId: userId,
  status: 'DRAFT_STATUS_DRAFT',
  revision: 1,
  lockedFields: [],
  proposal: { title: 'Скидка', regionIds: [] },
}
const auth = {
  validateSession: vi.fn().mockResolvedValue({ userId, verifiedEmail: 'user@example.test' }),
  refreshSession: vi.fn().mockResolvedValue({ accessToken: 'test' }),
}
const choice = {
  salesPointId: '018f4ca0-f068-7762-8a00-000000001061',
  name: 'Центр',
  address: 'Москва',
}
const point = { ...choice, isActive: true, revision: 1 }
const partners = {
  listOrganizationSalesPoints: vi.fn().mockResolvedValue({ items: [point], nextCursor: 'next' }),
  listCampaignSalesPoints: vi.fn().mockResolvedValue({ items: [choice] }),
  createSalesPoint: vi.fn().mockResolvedValue({ point }),
  updateSalesPoint: vi
    .fn()
    .mockResolvedValue({ point: { ...point, isActive: false, revision: 2 } }),
  getUserProfile: vi.fn().mockResolvedValue({ profile: { userId, canInvite: false } }),
  getUserAccess: vi.fn(),
}
const launcher = {
  createDraft: vi.fn().mockResolvedValue({ draft }),
  getDraft: vi.fn().mockResolvedValue({ draft }),
  listCampaigns: vi.fn().mockResolvedValue({ items: [draft], nextCursor: 'next' }),
  decideCampaign: vi.fn(),
  saveDraft: vi.fn().mockResolvedValue({ draft }),
  deleteDraft: vi.fn().mockResolvedValue({}),
}
let gateway: Awaited<ReturnType<typeof createGateway>> | undefined
let base: string
let signedIn = true

/** Устанавливает права независимо для каждого состояния Pact. */
function access(
  permissions = [
    'my-campaigns.access',
    'campaigns.create',
    'campaigns.edit',
    'campaigns.delete',
    'campaigns.read',
  ],
) {
  signedIn = true
  partners.getUserAccess.mockResolvedValue({ roleCode: 'partner-employee', permissions })
}

/** Для записи в справочник менеджеру достаточно прав организации. */
function managePoints() {
  signedIn = true
  partners.getUserAccess.mockResolvedValue({
    roleCode: 'partner-manager',
    permissions: ['organization.access', 'organization.points.manage'],
  })
  return Promise.resolve()
}

beforeAll(async () => {
  const config = readGatewayConfig({
    UNLEASH_URL: 'http://127.0.0.1:1/api',
    UNLEASH_API_TOKEN: 'test',
    LOG_LEVEL: 'error',
  })
  gateway = await createGateway({
    config,
    apps: createAppRegistry(
      new URL('../../../../server/apps/api-gateway/dist/openapi/', import.meta.url),
    ),
    beforeRequest: () => Promise.resolve(),
    validateResponses: true,
    testFlags: {
      [ORGANIZATION_SECTION]: true,
      [MY_CAMPAIGNS_SECTION]: true,
      [STATS_SECTION]: true,
    },
    authPolicy: new AuthPolicy(auth as unknown as AuthGrpcClient, [origin]),
    providers: [
      { provide: AuthGrpcClient, useValue: auth },
      { provide: PartnersGrpcClient, useValue: partners },
      { provide: LauncherGrpcClient, useValue: launcher },
      { provide: AUTH_ORIGINS, useValue: [origin] },
      { provide: VisitorCookies, useValue: {} },
      { provide: SuggestionGrpcClient, useValue: {} },
      { provide: EmailRateLimiter, useValue: {} },
      { provide: ClientIdentityResolver, useValue: {} },
    ],
  })
  await gateway.app.listen(0, '127.0.0.1')
  gateway.health.markReady()
  base = await gateway.app.getUrl()
})
afterAll(async () => {
  await gateway?.close()
})

it('004/T5, T13 и 006/T13 — Gateway выполняет HTTP Pact кабинета, включая 401, 403, 404 и 409', async () => {
  await new Verifier({
    provider: 'api-gateway',
    providerBaseUrl: base,
    pactUrls: [
      fileURLToPath(new URL('../../../pacts/http/partners-app-api-gateway.json', import.meta.url)),
    ],
    requestFilter: (req, _res, next) => {
      req.headers.origin = origin
      if (signedIn) req.headers.cookie = cookie
      next()
    },
    stateHandlers: {
      'сотрудник читает справочник': () => {
        access(['organization.access'])
        return Promise.resolve()
      },
      'сотрудник редактирует кампанию': () => {
        access(['my-campaigns.access', 'campaigns.edit'])
        return Promise.resolve()
      },
      'менеджер управляет точками': managePoints,
      'коллега изменил точку': () => {
        // ABORTED означает конфликт версии без повторной отправки команды.
        partners.updateSalesPoint.mockRejectedValueOnce({ code: 10 })
        return managePoints()
      },
      'право согласования отозвано': () => {
        access(['my-campaigns.access'])

        return Promise.resolve()
      },
      'возврат на доработку': () => {
        access(['my-campaigns.access', 'campaigns.approve'])
        launcher.decideCampaign.mockResolvedValueOnce({
          draft: { ...draft, revision: 3, status: 'DRAFT_STATUS_CHANGES_REQUIRED' },
        })
        return Promise.resolve()
      },
      'согласование менеджером': () => {
        access(['my-campaigns.access', 'campaigns.approve'])
        launcher.decideCampaign.mockResolvedValueOnce({
          draft: { ...draft, revision: 3, status: 'DRAFT_STATUS_APPROVED' },
        })
        return Promise.resolve()
      },
      'отправка комплекта': () => {
        access(['my-campaigns.access', 'campaigns.submit'])
        launcher.decideCampaign.mockResolvedValueOnce({
          draft: { ...draft, revision: 2, status: 'DRAFT_STATUS_PENDING' },
        })
        return Promise.resolve()
      },
      'сессия активна': () => {
        access()
        return Promise.resolve()
      },
      'refresh cookie действительна': () => {
        access()
        return Promise.resolve()
      },
      'флаги кабинета доступны': () => {
        access()
        return Promise.resolve()
      },
      'флаг статистики включён для пользователя': () => {
        access()
        return Promise.resolve()
      },
      'у пользователя подтверждена сессия и есть права кабинета': () => {
        access(['stats.access'])
        return Promise.resolve()
      },
      'партнёр впервые меняет предложение': () => {
        access()
        return Promise.resolve()
      },
      'нет сессии партнёра': () => {
        signedIn = false
        return Promise.resolve()
      },
      'нет права создания кампании': () => {
        access(['my-campaigns.access'])
        return Promise.resolve()
      },
      'кампания недоступна партнёру': () => {
        access()
        launcher.getDraft.mockRejectedValueOnce(Object.assign(new Error(), { code: 5 }))
        return Promise.resolve()
      },
      'версия кампании изменилась': () => {
        access()
        launcher.saveDraft.mockRejectedValueOnce(Object.assign(new Error(), { code: 10 }))
        return Promise.resolve()
      },
    },
  }).verifyProvider()
  expect(launcher.decideCampaign).toHaveBeenCalledTimes(3)
  expect(launcher.decideCampaign).toHaveBeenCalledWith(
    {
      target: { draftId: id, owner: { authenticated: { userId, companyId: '' } } },
      revision: 2,
      idempotencyKey: key,
      decision: 'CAMPAIGN_DECISION_REJECT',
      reason: 'Измените условия',
    },
    expect.anything(),
  )
  expect(launcher.createDraft).toHaveBeenCalledTimes(1)
  expect(launcher.createDraft).toHaveBeenCalledWith(
    {
      owner: { authenticated: { userId, companyId: '' } },
      idempotencyKey: key,
      profile: undefined,
      business: undefined,
      proposal: { title: 'Скидка', regionIds: [] },
    },
    expect.anything(),
  )
})

it('R2.3 — передаёт курсор, полную замену, ключ и ревизию удаления', async () => {
  access()
  const actor = { userId, companyId: '' }
  const target = { owner: { authenticated: actor }, draftId: id }
  const page = await fetch(base + path + '?limit=2&cursor=before', { headers })
  expect(page.status).toBe(200)
  expect(await page.json()).toMatchObject({ items: [{ id, status: 'draft' }], nextCursor: 'next' })
  expect(launcher.listCampaigns).toHaveBeenCalledWith(
    { actor, limit: 2, cursor: 'before' },
    expect.anything(),
  )
  const body = {
    revision: 1,
    business: { locations: [{ address: 'Москва' }] },
    proposal: { title: 'Скидка' },
  }
  const put = await fetch(base + path + '/' + id, {
    headers,
    method: 'PUT',
    body: JSON.stringify(body),
  })
  expect(put.status).toBe(200)
  expect(launcher.saveDraft).toHaveBeenLastCalledWith(
    {
      target,
      idempotencyKey: key,
      revision: 1,
      business: { inn: '', phone: '', locations: [{ address: 'Москва', name: '' }] },
      proposal: { title: 'Скидка', regionIds: [] },
    },
    expect.anything(),
  )
  const removed = await fetch(base + path + '/' + id + '?revision=2', { headers, method: 'DELETE' })
  expect(removed.status).toBe(204)
  expect(launcher.deleteDraft).toHaveBeenCalledWith(
    { target, idempotencyKey: key, revision: 2 },
    expect.anything(),
  )
})
