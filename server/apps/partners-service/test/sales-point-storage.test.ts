import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it, onTestFinished } from 'vitest'
import { createDatabase, PrismaSalesPointRepository } from '../src/infrastructure/prisma'
import { salesPointFixture } from './sales-point-fixture.ts'

const databaseUrl = process.env['TEST_PARTNERS_DATABASE_URL']
if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith('_test')) {
  throw new Error('Нужна отдельная тестовая база Partners')
}
const db = createDatabase({ databaseUrl, databaseTimeoutMs: 5000 })
const repository = new PrismaSalesPointRepository(db)

afterAll(async () => {
  await db.$disconnect()
})

describe('Справочник точек Partners', () => {
  it('R5.1–R5.3, R5.5 — возвращает текущие адреса в порядке выбора без новых точек', async () => {
    const { organizationId, active, inactive, dispose } = await salesPointFixture(db)
    onTestFinished(dispose)
    expect(await repository.findActivity(organizationId, active.id)).toBe(true)
    expect(await repository.findActivity(organizationId, inactive.id)).toBe(false)

    const ids = [inactive.id, active.id]
    const previous = await repository.findOrganization(organizationId, ids)
    expect(previous?.salesPoints.map((point) => point.address)).toEqual([
      inactive.address,
      active.address,
    ])

    await db.salesPoint.update({
      where: { id: active.id },
      data: { address: 'Новая улица, 5', isActive: false },
    })
    await db.salesPoint.create({
      data: { id: randomUUID(), organizationId, name: 'Запад', address: 'Третья улица, 3' },
    })
    const current = await repository.findOrganization(organizationId, ids)
    expect(current?.salesPoints).toEqual([
      { salesPointId: inactive.id, name: inactive.name, address: inactive.address },
      { salesPointId: active.id, name: active.name, address: 'Новая улица, 5' },
    ])
    expect(await repository.findActivity(organizationId, active.id)).toBe(false)
    expect((await repository.findOrganization(organizationId, []))?.salesPoints).toEqual([])
  })

  it('R5.4 — не возвращает частичные данные при чужой или отсутствующей точке', async () => {
    const own = await salesPointFixture(db)
    onTestFinished(own.dispose)
    const other = await salesPointFixture(db)
    onTestFinished(other.dispose)
    for (const invalidId of [other.active.id, randomUUID()]) {
      expect(
        await repository.findOrganization(own.organizationId, [own.active.id, invalidId]),
      ).toBeNull()
      expect(await repository.findActivity(own.organizationId, invalidId)).toBeNull()
    }
    expect(await repository.findOrganization(randomUUID(), [])).toBeNull()
  })
})
