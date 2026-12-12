export function readInWorker<T extends object>(
  file: Blob, start: () => Worker, signal: AbortSignal | undefined, timeoutMs: number, errorMessage: string,
): Promise<T> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted()
    const worker = start()
    const cleanup = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      worker.terminate()
    }
    const fail = (error: unknown) => { cleanup(); reject(error instanceof Error ? error : new Error(errorMessage, { cause: error })) }
    const abort = () => { fail(signal?.reason); }
    const timer = setTimeout(() => { fail(new Error('Чтение файла заняло слишком много времени.')); }, timeoutMs)

    signal?.addEventListener('abort', abort, {once:true})
    worker.onerror = worker.onmessageerror = () => { fail(new Error(errorMessage)); }
    worker.onmessage = ({data}: MessageEvent<T | {error:string}>) => {
      if ('error' in data) { fail(new Error(data.error)); return }
      cleanup()
      resolve(data)
    }
    try { worker.postMessage(file) } catch (error) { fail(error) }
  })
}
