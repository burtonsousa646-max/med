import type { Prisma, PrismaClient } from './generated/client.ts'
import type { CommandIdentity } from './record-command.types.ts'

/**
 * Атомарно сохраняет изменение и ревизию результата. Вызывается после проверки доступа.
 * При гонке уникальный ключ откатывает всю проигравшую транзакцию. Вызывающий код
 * сверяет сохранённый результат после отката. Внутри write допустимы только операции БД.
 */
export function recordCommand(
  db: PrismaClient,
  identity: CommandIdentity,
  write: (transaction: Prisma.TransactionClient) => Promise<number>,
) {
  return db.$transaction(async (transaction) => {
    const resultRevision = await write(transaction)
    return transaction.commandReceipt.create({
      data: { ...identity, resultRevision },
    })
  })
}
