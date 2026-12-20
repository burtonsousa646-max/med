import { describe, expect, it, vi } from 'vitest'
import { normalizeError } from '../errors.ts'
import { RequestScope } from '../grpc'
import type { SectionOperationAccess } from '../openapi'
import { sectionFlags, STAFF_CAMPAIGNS_SECTION, STATS_SECTION } from './feature-flags.ts'
import { SectionAccessPolicy } from './section-access-policy.ts'

const identity = { userId: 'synthetic-user', verifiedEmail: 'user@example.test' }
const policy: SectionOperationAccess = {
  section: 'stats',
  sectionPermission: 'stats.access',
  actionPermissions: ['stats.export', 'stats.details'],
  flag: STATS_SECTION,
}

function fixture(permissions: string[], enabled: boolean) {
  const getUserAccess = vi.fn().mockResolvedValue({ roleCode: 'partner-employee', permissions })
  const isEnabled = vi.fn().mockReturnValue(enabled)
  const access = new SectionAccessPolicy({ getUserAccess }, { isEnabled })
  const scope = new RequestScope(5000)
  return { access, scope, getUserAccess, isEnabled }
}

describe('010/T3: допуск к операциям раздела', () => {
  it('R4.2 и R4.3: право действия и флаг не заменяют право раздела', async () => {
    const f = fixture(['stats.export', 'stats.details'], true)
    const result = await f.access.authorize(policy, identity, f.scope).catch(normalizeError)
    expect(result).toEqual({
      status: 403,
      body: {
        code: 'section_access_denied',
        message: 'Нет доступа к разделу',
        details: { section: 'stats' },
      },
    })
    expect(f.getUserAccess).toHaveBeenCalledWith({ userId: identity.userId }, f.scope)
  })

  it('R4.5 и R4.6: отзыв одного из прав действует на следующем запросе', async () => {
    const f = fixture(['stats.access', 'stats.export', 'stats.details'], true)
    await expect(f.access.authorize(policy, identity, f.scope)).resolves.toBeUndefined()
    f.getUserAccess.mockResolvedValueOnce({
      roleCode: 'partner-employee',
      permissions: ['stats.access', 'stats.export'],
    })
    const nextScope = new RequestScope(5000)
    expect(
      await f.access.authorize(policy, identity, nextScope).catch(normalizeError),
    ).toMatchObject({
      status: 403,
      body: { code: 'operation_access_denied' },
    })
    expect(f.getUserAccess).toHaveBeenLastCalledWith({ userId: identity.userId }, nextScope)
    expect(f.getUserAccess).toHaveBeenCalledTimes(2)
  })

  it.each(sectionFlags)('различает состояния флага %s в контексте сессии', async (flag) => {
    const f = fixture(['stats.access', 'stats.export', 'stats.details'], false)
    const sectionPolicy = { ...policy, flag }
    expect(
      await f.access.authorize(sectionPolicy, identity, f.scope).catch(normalizeError),
    ).toMatchObject({
      status: 403,
      body: { code: 'section_access_denied' },
    })
    f.isEnabled.mockReturnValue(true)
    await expect(f.access.authorize(sectionPolicy, identity, f.scope)).resolves.toBeUndefined()
    expect(f.isEnabled).toHaveBeenCalledWith(flag, { userId: identity.userId })
  })

  it('не подменяет недоступность Partners запретом доступа', async () => {
    const f = fixture([], true)
    f.getUserAccess.mockRejectedValueOnce(new Error('private'))
    expect(await f.access.authorize(policy, identity, f.scope).catch(normalizeError)).toMatchObject(
      {
        status: 503,
        body: { code: 'service_unavailable' },
      },
    )
  })
})

describe('010/T15 — область кампаний сотрудника', () => {
  const campaigns: SectionOperationAccess = {
    section: 'staff-campaigns',
    sectionPermission: 'staff-campaigns.access',
    flag: STAFF_CAMPAIGNS_SECTION,
  }
  const permissions = [campaigns.sectionPermission]
  it('R4.9 — назначение, перевод и отзыв действуют в одной сессии со следующего запроса', async () => {
    const f = fixture(permissions, true)
    const employee = { roleCode: 'platform-branch-employee', permissions }
    const read = () => f.access.authorize(campaigns, identity, new RequestScope(5000))
    f.getUserAccess.mockResolvedValue(employee)
    await expect(read()).rejects.toMatchObject({ status: 403 })
    for (const branchId of [
      '018f4ca0-f068-7762-8a00-000000000004',
      '018f4ca0-f068-7762-8a00-000000000005',
    ]) {
      f.getUserAccess.mockResolvedValueOnce({ ...employee, branchId })
      await expect(read()).resolves.toEqual({ kind: 'branch', userId: identity.userId, branchId })
    }
    await expect(read()).rejects.toMatchObject({ status: 403 })
    expect(f.getUserAccess).toHaveBeenCalledTimes(4)
  })
  it('R4.10 — только менеджер платформы получает все филиалы', async () => {
    const f = fixture(permissions, true)
    await expect(f.access.authorize(campaigns, identity, f.scope)).rejects.toMatchObject({
      status: 403,
    })
    f.getUserAccess.mockResolvedValueOnce({ roleCode: 'platform-manager-employee', permissions })
    await expect(f.access.authorize(campaigns, identity, f.scope)).resolves.toEqual({
      kind: 'all',
      userId: identity.userId,
    })
  })
})
