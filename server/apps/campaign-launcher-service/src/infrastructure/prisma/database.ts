import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/client.ts'

/** Создаёт клиент собственной базы Launcher с ограничением времени подключения и запросов. */
export function createDatabase(databaseUrl: string, timeoutMs: number): PrismaClient {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
    throw new RangeError('Время ожидания базы должно быть положительным целым числом миллисекунд')
  }
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: databaseUrl,
      connectionTimeoutMillis: timeoutMs,
      statement_timeout: timeoutMs,
      query_timeout: timeoutMs,
    }),
  })
}
