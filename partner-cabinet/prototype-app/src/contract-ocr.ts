import { readInWorker } from './file-worker.ts'

export type ContractOcrResult = { text: string } | { error: string }

export async function recognizeContractImage(file: Blob, signal?: AbortSignal): Promise<string> {
  const {text} = await readInWorker<{text:string}>(file,
    () => new Worker(new URL('./contract-ocr.worker.ts', import.meta.url), { type: 'module' }),
    signal, 90_000, 'Не удалось запустить распознавание изображения.')
  return text
}
