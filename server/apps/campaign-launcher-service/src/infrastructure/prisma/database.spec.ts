import { describe, expect, it } from 'vitest'
import { createDatabase } from './database.ts'

describe('Подключение к базе Launcher', () => {
  it.each([0, -1, 1.5, Number.NaN])(
    'отклоняет некорректный таймаут %s до подключения',
    (timeout) => {
      expect(() => createDatabase('postgresql://localhost/launcher', timeout)).toThrow(RangeError)
    },
  )
})
