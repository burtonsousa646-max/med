import { hasControlCharacters } from '../shared/json-data.ts'
import { Unzip, UnzipInflate, zipSync } from 'fflate'
import type { DocumentOptions } from '@office-open/doc'
import type { CellObject } from 'xlsx'
import { extractRequisites } from '../shared/extract-requisites.ts'
import type { OfficeScanParts } from './contract-office-scan.ts'

const maxExpandedBytes = 24 * 1024 * 1024
const maxOutputLength = 256 * 1024
const unreadable = 'Не удалось прочитать файл. Проверьте формат, снимите защиту или введите реквизиты вручную'
const tooMuchText = 'В файле слишком много текста для распознавания реквизитов'

export type OfficeReadResult = { text: string; scan?: OfficeScanParts }

function prepareOfficeZip(bytes: Uint8Array, format: 'docx' | 'xlsx') {
  const files: Record<string, Uint8Array> = {}
  Object.setPrototypeOf(files, null)
  const names = new Set<string>()
  let expanded = 0
  const unzip = new Unzip(entry => {
    if (names.size >= 2048 || names.has(entry.name) || entry.name.length > 512 ||
      /(?:^|\/)(?:\.?\.|__proto__)(?:\/|$)|\\|^\//u.test(entry.name) || hasControlCharacters(entry.name, false) ||
      (entry.originalSize ?? 0) > maxExpandedBytes - expanded) {
      throw new Error(unreadable)
    }
    names.add(entry.name)
    const chunks: Uint8Array[] = []
    let length = 0
    entry.ondata = (error, chunk, final) => {
      if (error) throw error
      expanded += chunk.byteLength
      if (expanded > maxExpandedBytes) throw new Error(unreadable)
      length += chunk.byteLength
      if (chunk.byteLength) chunks.push(chunk)
      if (final) {
        if (entry.originalSize !== undefined && length !== entry.originalSize) throw new Error(unreadable)
        const content = new Uint8Array(length)
        let offset = 0
        for (const part of chunks) {
          content.set(part, offset)
          offset += part.byteLength
        }
        files[entry.name] = content
      }
    }
    entry.start()
  })
  unzip.register(UnzipInflate)

  // Bound each inflate call even if metadata understates the expanded size.
  const chunkSize = 16 * 1024
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    unzip.push(bytes.subarray(offset, offset + chunkSize), offset + chunkSize >= bytes.length)
  }
  const mainPart = format === 'docx' ? 'word/document.xml' : 'xl/workbook.xml'
  if (!Object.hasOwn(files, '[Content_Types].xml') || !Object.hasOwn(files, mainPart)) throw new Error(unreadable)

  return files
}

function scanParts(files: Record<string, Uint8Array>, format: OfficeScanParts['format']): OfficeScanParts | undefined {
  const xml: OfficeScanParts['xml'] = {}
  Object.setPrototypeOf(xml, null)
  const images: OfficeScanParts['images'] = {}
  Object.setPrototypeOf(images, null)
  const docxPart = /^word\/(?:document\.xml|_rels\/document\.xml\.rels)$/u
  const xlsxPart = /^xl\/(?:(?:workbook\.xml|_rels\/workbook\.xml\.rels)|(?:worksheets|drawings)\/(?:[^/]+\.xml|_rels\/[^/]+\.xml\.rels))$/u
  const media = format === 'docx' ? /^word\/media\//u : /^xl\/media\//u
  const decoder = new TextDecoder()
  let xmlBytes = 0
  let mediaBytes = 0
  let imageCount = 0
  for (const [name, bytes] of Object.entries(files)) {
    if ((format === 'docx' ? docxPart : xlsxPart).test(name)) {
      xmlBytes += bytes.byteLength
      if (xmlBytes > 1024 * 1024) return
      xml[name] = decoder.decode(bytes)
    } else if (media.test(name)) {
      const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, i) => bytes[i] === byte)
      const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
      if (!png && !jpeg) continue
      mediaBytes += bytes.byteLength
      if (++imageCount > 8 || bytes.byteLength > 3 * 1024 * 1024 || mediaBytes > 6 * 1024 * 1024) return
      images[name] = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: png ? 'image/png' : 'image/jpeg' })
    }
  }
  if (imageCount) return { format, xml, images }
}

function wordText(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value !== 'object' || value === null) return ''
  if ('paragraph' in value) return wordText(value.paragraph) + '\n'
  if ('table' in value) return wordText(value.table)
  if ('rows' in value && Array.isArray(value.rows)) return value.rows.map(wordText).join('\n')
  if ('cells' in value && Array.isArray(value.cells)) return value.cells.map(wordText).join('\n')
  if ('textbox' in value) return wordText(value.textbox)
  if ('insertion' in value) return wordText(value.insertion)
  if ('text' in value && typeof value.text === 'string') return value.text
  if ('break' in value) return '\n'
  if ('children' in value && Array.isArray(value.children)) return value.children.map(wordText).join('')
  return ''
}

function legacyWordText(document: DocumentOptions) {
  return document.sections.map(section => {
    const children = [
      ...(section.headers?.default ?? []),
      ...section.children,
      ...(section.footers?.default ?? []),
    ]
    return children.map(wordText).join('\n')
  }).join('\n')
}

function cellText(cell: CellObject) {
  if (cell.t === 's') return String(cell.v ?? '')
  if (cell.t !== 'n' || typeof cell.v !== 'number') return ''
  // Excel preserves at most 15 significant digits in numeric cells.
  if (Math.abs(cell.v) >= 1e15) return ''
  if (Number.isInteger(cell.v)) {
    return cell.w && /^0\d+$/u.test(cell.w) ? cell.w : String(cell.v)
  }
  return cell.w ?? String(cell.v)
}

export async function readOfficeFile(file: File): Promise<OfficeReadResult> {
  const format = file.name.split('.').at(-1)?.toLowerCase()
  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  const hasMagic = (magic: number[]) => magic.every((byte, index) => bytes[index] === byte)
  const ole = hasMagic([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
  const zip = hasMagic([0x50, 0x4b, 0x03, 0x04])
  const biff = [0x00, 0x02, 0x04, 0x08].includes(bytes[1]) && bytes[0] === 0x09
  let text: string
  let zipParts: ReturnType<typeof prepareOfficeZip> | undefined

  if (format === 'docx' && zip) {
    const { extractRawText } = await import('mammoth')
    zipParts = prepareOfficeZip(bytes, format)
    const archive = zipSync(zipParts, { level: 0 })
    const input = typeof Buffer === 'undefined'
      ? { arrayBuffer: archive.buffer }
      : { buffer: Buffer.from(archive) }
    text = (await extractRawText(input)).value
  } else if (format === 'doc' && ole) {
    const { parseDocument } = await import('@office-open/doc')
    text = legacyWordText(parseDocument(bytes))
  } else if ((format === 'xlsx' && zip) || (format === 'xls' && (ole || biff))) {
    const { read, set_cptable, utils } = await import('xlsx')
    if (format === 'xls') set_cptable(await import('xlsx/dist/cpexcel.full.mjs'))
    if (format === 'xlsx') zipParts = prepareOfficeZip(bytes, format)
    const archive = zipParts ? zipSync(zipParts, { level: 0 }) : bytes
    const workbook = read(archive, { type: 'array', cellFormula: false, cellHTML: false, cellStyles: true })
    text = workbook.SheetNames.filter((_, index) => !workbook.Workbook?.Sheets?.[index]?.Hidden).map(name => {
      const sheet = workbook.Sheets[name]
      const cells = Object.entries(sheet)
        .filter(([address]) => /^[A-Z]{1,3}[1-9][0-9]*$/u.test(address))
        .map(([address, cell]: [string, CellObject]) => ({ position: utils.decode_cell(address), text: cellText(cell) }))
        .filter(({ position, text }) => text.trim() && !sheet['!rows']?.[position.r]?.hidden && !sheet['!cols']?.[position.c]?.hidden)
        .sort((a, b) => a.position.r - b.position.r || a.position.c - b.position.c)
      const rows = new Map<number, typeof cells>()
      for (const cell of cells) {
        const row = rows.get(cell.position.r) ?? []
        row.push(cell)
        rows.set(cell.position.r, row)
      }
      return Array.from(rows.values(), row => {
        const [label, value] = row
        // В карточке «Должность подписанта | Директор» второе слово относится к полю этой же строки.
        if (row.length === 2 && label.position.c === 0 && value.position.c === 1) {
          return label.text.trimEnd() + ' ' + value.text.trimStart()
        }
        return row.map(cell => cell.text).join('\n')
      }).join('\n')
    }).join('\n\n')
  } else {
    throw new Error(unreadable)
  }

  const result = text.trim()
  if (result.length > maxOutputLength) throw new Error(tooMuchText)
  if (zipParts && (format === 'docx' || format === 'xlsx')) {
    const requisites = extractRequisites(result)
    if (!requisites.inn && Object.keys(requisites.details).every(key => key === 'legalName')) {
      return { text: result, scan: scanParts(zipParts, format) }
    }
  }
  return { text: result }
}

if (typeof self !== 'undefined' && typeof document === 'undefined') {
  async function handleFile({ data }: MessageEvent<File>) {
    try {
      self.postMessage(await readOfficeFile(data))
    } catch (error) {
      const message = error instanceof Error && error.message
      self.postMessage({
        error: message === tooMuchText ? message : unreadable,
      })
    }
  }
  self.addEventListener('message', (event: MessageEvent<File>) => { void handleFile(event) })
}
