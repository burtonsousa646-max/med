export type OfficeScanParts = {
  format: 'docx' | 'xlsx'
  xml: Record<string, string>
  images: Record<string, Blob>
}

const office = 'http://schemas.openxmlformats.org'
const relationshipNs = office + '/officeDocument/2006/relationships'
const drawingNs = office + '/drawingml/2006'
const sheetNs = office + '/spreadsheetml/2006/main'

export function findOfficeScan({ format, xml, images }: OfficeScanParts): Blob | undefined {
  const documents = new Map<string, Document | undefined>()
  const parser = new DOMParser()
  const candidates = new Set<string>()
  const maxReferences = 256
  let references = 0

  function part(path: string) {
    if (documents.has(path)) return documents.get(path)
    documents.set(path, undefined)
    if (!Object.hasOwn(xml, path) || /<!DOCTYPE|<!ENTITY/iu.test(xml[path])) return
    const doc = parser.parseFromString(xml[path], 'application/xml')
    if (doc.getElementsByTagName('parsererror').length) return
    documents.set(path, doc)
    return doc
  }

  function target(source: string, id: string | null, type: 'worksheet' | 'drawing' | 'image') {
    if (!id || ++references > maxReferences) return
    const slash = source.lastIndexOf('/') + 1
    const relationships = part(source.slice(0, slash) + '_rels/' + source.slice(slash) + '.rels')
    const links = [...(relationships?.getElementsByTagNameNS(office + '/package/2006/relationships', 'Relationship') ?? [])]
      .filter(link => link.getAttribute('Id') === id)
    if (links.length !== 1) return
    const link = links[0]
    const mode = link.getAttribute('TargetMode')
    const path = link.getAttribute('Target')?.trim()
    if ((mode && mode !== 'Internal') || link.getAttribute('Type') !== relationshipNs + '/' + type ||
      !path || /^(?:\/\/|[a-z][a-z0-9+.-]*:)|[\\?#]/iu.test(path)) return
    try {
      const url = new URL(path, 'https://office.invalid/' + source)
      if (url.origin === 'https://office.invalid') return decodeURIComponent(url.pathname.slice(1))
    } catch {
      return
    }
  }

  function findPictures(source: string, container: Element | null | undefined, pictureNs: string) {
    for (const picture of [...(container?.getElementsByTagNameNS(pictureNs, 'pic') ?? [])]) {
      for (const reference of [...picture.getElementsByTagNameNS(drawingNs + '/main', 'blip')]) {
        const path = target(source, reference.getAttributeNS(relationshipNs, 'embed'), 'image')
        if (path && Object.hasOwn(images, path)) candidates.add(path)
      }
    }
  }

  if (format === 'docx') {
    const path = 'word/document.xml'
    const body = part(path)?.getElementsByTagNameNS(office + '/wordprocessingml/2006/main', 'body')[0]
    findPictures(path, body, drawingNs + '/picture')
  } else {
    const path = 'xl/workbook.xml'
    for (const sheet of [...(part(path)?.getElementsByTagNameNS(sheetNs, 'sheet') ?? [])]) {
      if (sheet.getAttribute('state') && sheet.getAttribute('state') !== 'visible') continue
      const sheetPath = target(path, sheet.getAttributeNS(relationshipNs, 'id'), 'worksheet')
      if (!sheetPath) continue
      for (const drawing of [...(part(sheetPath)?.getElementsByTagNameNS(sheetNs, 'drawing') ?? [])]) {
        const drawingPath = target(sheetPath, drawing.getAttributeNS(relationshipNs, 'id'), 'drawing')
        if (drawingPath) findPictures(drawingPath, part(drawingPath)?.documentElement, drawingNs + '/spreadsheetDrawing')
      }
    }
  }

  return references <= maxReferences && candidates.size === 1 ? images[candidates.values().next().value!] : undefined
}
