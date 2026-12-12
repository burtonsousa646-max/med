import type { HonoRequest } from 'hono'

import { jsonObject } from '../shared/json-data.ts'
export { jsonObject, jsonArray, stringArray, isControlCharacter, hasControlCharacters } from '../shared/json-data.ts'

/** Читает JSON запроса. Для отсутствующего или некорректного тела возвращает null. */
export async function requestObject(request: HonoRequest | Request) {
  const value: unknown = await request.json().catch(() => null)
  return jsonObject(value)
}
