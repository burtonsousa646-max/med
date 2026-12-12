import Tesseract from 'tesseract.js'
import workerPath from 'tesseract.js/dist/worker.min.js?url'
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'
import type { ContractOcrResult } from './contract-ocr'

async function recognize(event: MessageEvent<Blob>) {
  let result: ContractOcrResult
  let worker: Tesseract.Worker | undefined
  try {
    worker = await new Promise<Tesseract.Worker>((resolve, reject) => {
      // Ошибка загрузки языка приходит в обработчик, пока createWorker ещё ждёт инициализацию.
      Tesseract.createWorker('rus+eng', Tesseract.OEM.LSTM_ONLY, {
        workerPath,
        corePath,
        langPath: `${import.meta.env.BASE_URL}contract-ocr`,
        workerBlobURL: false,
        errorHandler: reject,
      }).then(resolve, reject)
    })
    await worker.setParameters({ tessedit_pageseg_mode: Tesseract.PSM.AUTO })
    const { data } = await worker.recognize(event.data)
    result = { text: data.text.trim() }
  } catch {
    result = { error: 'Не удалось распознать изображение.' }
  } finally {
    await worker?.terminate()
  }
  self.postMessage(result)
}
self.addEventListener('message', (event: MessageEvent<Blob>) => { void recognize(event) }, { once: true })
