import { describe, expect, it, vi } from 'vitest'
import type { OfferBundle } from '../../application/offer-repository.ts'
import type { PrismaClient } from './generated/client.ts'
import { PrismaOfferRepository } from './offer-repository.ts'

describe('Проверка комплекта', () => {
  it('отклоняет неполный комплект до начала транзакции', async () => {
    const transaction = vi.fn()
    const repository = new PrismaOfferRepository({
      $transaction: transaction,
    } as unknown as PrismaClient)
    await expect(repository.save({} as OfferBundle)).rejects.toThrow(
      'Для сохранения нужны кампания, оффер и оформление',
    )
    expect(transaction).not.toHaveBeenCalled()
  })
})
