/** Проверяет, что значение JSON — список с элементами, которые ещё предстоит проверить. */
export function jsonArray(value: unknown): value is unknown[] {
  return Array.isArray(value)
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Возвращает поля JSON-объекта для поэлементной проверки. */
export function jsonObject(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null
}

/** Проверяет массив строк без преобразования элементов. */
export function stringArray(value: unknown): value is string[] {
  return jsonArray(value) && value.every(item => typeof item === 'string')
}

/** Проверяет код ASCII от NUL до US; при необходимости включает DEL. */
export function isControlCharacter(char: string, includeDelete = true) {
  const code = char.charCodeAt(0)
  return code < 32 || (includeDelete && code === 127)
}

/** Проверяет, содержит ли строка управляющие символы ASCII. */
export function hasControlCharacters(value: string, includeDelete = true) {
  return Array.from(value).some(char => isControlCharacter(char, includeDelete))
}
