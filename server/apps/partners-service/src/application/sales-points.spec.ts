import { describe, expect, it, vi } from 'vitest'
import { SalesPoints } from './sales-points.ts'

const organizationId = '018f4ca0-f068-7762-8a00-000000000001'
const pointId = '018f4ca0-f068-7762-8a00-000000000002'

/** Подменяет только порт чтения, чтобы проверить валидацию до обращения к БД. */
function fixture() {
  const repository = { findOrganization: vi.fn(), findActivity: vi.fn() }
  return { repository, service: new SalesPoints(repository) }
}

describe('006/T12 — проверка выбранных точек', () => {
  it('R5.4 — отклоняет повторы и некорректные UUID до чтения', async () => {
    const { repository, service } = fixture()
    await expect(
      service.getOfferOrganization(organizationId, [pointId, pointId.toUpperCase()]),
    ).rejects.toThrow('invalid_input')
    await expect(service.getOfferOrganization('bad', [])).rejects.toThrow('invalid_input')
    await expect(service.getOfferOrganization(organizationId, ['bad'])).rejects.toThrow(
      'invalid_input',
    )
    await expect(service.checkSalesPointOrganization(organizationId, '')).rejects.toThrow(
      'invalid_input',
    )
    expect(repository.findActivity).not.toHaveBeenCalled()
    expect(repository.findOrganization).not.toHaveBeenCalled()
  })

  it('R5.2 — не путает неактивную точку с чужой', async () => {
    const { repository, service } = fixture()
    repository.findActivity.mockResolvedValueOnce(false).mockResolvedValueOnce(null)
    expect(await service.checkSalesPointOrganization(organizationId, pointId)).toEqual({
      belongsToOrganization: true,
      isActive: false,
    })
    await expect(service.checkSalesPointOrganization(organizationId, pointId)).rejects.toThrow(
      'not_found',
    )
  })
})
