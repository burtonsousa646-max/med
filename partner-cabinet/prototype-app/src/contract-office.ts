import { contractFileLimit } from '../shared/campaign-contract.ts'
import { extractRequisites } from '../shared/extract-requisites.ts'
import { readInWorker } from './file-worker.ts'
import { findOfficeScan } from './contract-office-scan.ts'
import type { OfficeReadResult } from './contract-office.worker.ts'

export async function readContractOffice(file: File, signal?: AbortSignal): Promise<string> {
  signal?.throwIfAborted()
  if (!file.size || file.size > contractFileLimit) {
    throw new Error('Выберите непустой файл размером до 3 МБ')
  }

  const { text, scan } = await readInWorker<OfficeReadResult>(file,
    () => new Worker(new URL('./contract-office.worker.ts', import.meta.url), { type: 'module' }),
    signal, 15_000, 'Не удалось прочитать файл. Проверьте формат или введите реквизиты вручную.')

  signal?.throwIfAborted()
  const image = scan && findOfficeScan(scan)
  if (image) {
    const { recognizeContractImage } = await import('./contract-ocr.ts')
    const imageText = await recognizeContractImage(image, signal)
    const requisites = extractRequisites(imageText)
    if (requisites.inn || Object.keys(requisites.details).length) return imageText
  }
  if (text) return text
  throw new Error('В файле нет доступных реквизитов. Загрузите нужный скан отдельно как изображение')
}
