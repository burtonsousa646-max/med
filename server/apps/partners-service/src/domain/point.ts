import { ProfileError } from './profile.ts'

/** Нормализует обязательное поле перед сравнением повтора и сохранением. */
export function pointText(value: string) {
  const text = value.trim()
  if (!text || text.includes('\0')) throw new ProfileError('invalid_input')
  return text
}

/** Только актуальная ревизия может быть увеличена в пределах uint32 контракта. */
export function nextPointRevision(current: number, expected: number) {
  if (current !== expected || current === 0xffffffff) throw new ProfileError('point_conflict')
  return current + 1
}
