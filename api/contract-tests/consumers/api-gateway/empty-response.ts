import { expect } from 'vitest'

/** Проверяет пустой ответ protobuf через нативный транспорт Pact, сохраняя все проверки запроса. */
export async function verifyEmptyResponse(
  transport: unknown,
  directory: string,
  execute: (port: number) => Promise<void>,
) {
  // Pact JS пытается прочитать пустое protobuf-сообщение до запуска callback.
  // Используем тот же mock-сервер и его проверку, не меняя контракт пустого ответа.
  const native = transport as {
    port: number
    pact: {
      mockServerMatchedSuccessfully(port: number): boolean
      mockServerMismatches(port: number): unknown
      writePactFileForPluginServer(port: number, path: string, overwrite: boolean): void
      cleanupMockServer(port: number): void
      cleanupPlugins(): void
    }
    cleanupFn(): void
  }
  try {
    await execute(native.port)
    expect(native.pact.mockServerMismatches(native.port)).toEqual([])
    expect(native.pact.mockServerMatchedSuccessfully(native.port)).toBe(true)
    native.pact.writePactFileForPluginServer(native.port, directory, true)
  } finally {
    native.pact.cleanupMockServer(native.port)
    native.pact.cleanupPlugins()
    native.cleanupFn()
  }
}
