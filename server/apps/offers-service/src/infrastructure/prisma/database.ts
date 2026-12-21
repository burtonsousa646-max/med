import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/client.ts'

/** Создаёт пул Offers с ограничением времени подключения и выполнения запросов. */
export function createDatabase(databaseUrl: string, timeoutMs: number): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: databaseUrl,
      connectionTimeoutMillis: timeoutMs,
      statement_timeout: timeoutMs,
      query_timeout: timeoutMs,
    }),
  })
}

export type OffersDatabase = ReturnType<typeof createDatabase>
export const OFFERS_DATABASE = Symbol('OffersDatabase')

/** Проверяет соединение с БД без чтения пользовательских данных. */
export async function probeDatabase(db: OffersDatabase) {
  await db.$queryRaw`SELECT 1`
}
