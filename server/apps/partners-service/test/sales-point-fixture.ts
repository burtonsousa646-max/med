import { randomInt, randomUUID } from 'node:crypto'
import type { PartnersDatabase } from '../src/infrastructure/prisma'

/** Создаёт организацию с двумя точками и контактами, запрещёнными для внешней выдачи. */
export async function salesPointFixture(
  db: PartnersDatabase,
  fixed?: { organizationId: string; inn: string; salesPointId: string },
) {
  const userId = randomUUID()
  const organizationId = fixed?.organizationId ?? randomUUID()
  const inn = fixed?.inn ?? String(randomInt(100_000_000_000, 1_000_000_000_000))
  const active = {
    id: fixed?.salesPointId ?? randomUUID(),
    name: 'Центр',
    address: 'Первая улица, 1',
  }
  const inactive = { id: randomUUID(), name: 'Юг', address: 'Вторая улица, 2', isActive: false }
  await db.$transaction([
    db.userProfile.create({
      data: {
        id: userId,
        registrationId: randomUUID(),
        registrationEmail: 'test@example.test',
        contactEmail: 'hidden@example.test',
        phone: '+70000000000',
      },
    }),
    db.organization.create({
      data: {
        id: organizationId,
        inn,
        customerName: 'Магазин',
        firstRepresentativeId: userId,
        salesPoints: { create: [active, inactive] },
      },
    }),
    db.userProfile.update({ where: { id: userId }, data: { organizationId } }),
  ])

  /** Удаляет только данные этого сценария с учётом взаимных ссылок. */
  async function dispose() {
    await db.$transaction([
      db.salesPointReceipt.deleteMany({ where: { organizationId } }),
      db.salesPoint.deleteMany({ where: { organizationId } }),
      db.userProfile.update({ where: { id: userId }, data: { organizationId: null } }),
      db.organization.delete({ where: { id: organizationId } }),
      db.userProfile.delete({ where: { id: userId } }),
    ])
  }
  return { userId, organizationId, inn, active, inactive, dispose }
}
