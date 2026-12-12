import type { OfferDraft } from '../../shared/campaign-offer.ts'
import creativeCatalog from '../../public/img/offer-variants/catalog.json' with { type: 'json' }
import { campaignAllowedStage, campaignStages, emptyCampaignDraft, isCampaignDraft, normalizeCampaignEmail, type CampaignDraft } from '../../shared/campaign-draft.ts'
export { campaignAllowedStage, campaignStages, emptyCampaignDraft, isCampaignDraft, type CampaignDraft } from '../../shared/campaign-draft.ts'

type EditorImageSource = 'partner' | 'generated' | 'library'

export type StoredCampaignDraft = CampaignDraft & {
  manualSteps?: number[];
  bySite?: boolean;
  contactEmailInput?: string;
  emailCheck?: { email: string };
  syncId?: string; submitted?: boolean; registeredAddress?: string;
  creativeVariant?: number; artworkImage?: File; editorImage?: File | null; editorLayout?: OfferDraft['layout'];
  editorImageSource?: EditorImageSource;
  offerCutout?: File; keepOriginalImage?: boolean; logoWebsite?: string; skippedLogoWebsite?: string;
}

export function campaignDraftForServer(draft: StoredCampaignDraft): CampaignDraft {
  const {
    bySite: _bySite, manualSteps: _manualSteps, contactEmailInput: _contactEmailInput,
    creativeVariant: _creativeVariant, artworkImage: _artworkImage, editorImage: _editorImage,
    editorImageSource: _editorImageSource, editorLayout: _editorLayout, offerCutout, keepOriginalImage,
    logoWebsite: _logoWebsite, skippedLogoWebsite: _skippedLogoWebsite, emailCheck: _emailCheck, ...fields
  } = draft
  const offerImage = keepOriginalImage || draft.offer.layout === 'photo' || draft.offer.layout === 'artwork' ? draft.offerImage : offerCutout ?? draft.offerImage
  return { ...fields, offerImage }
}

export function restoreEditorImage(draft: StoredCampaignDraft): { file: File; source: EditorImageSource } | null {
  const file = draft.offer.layout === 'artwork' ? draft.editorImage : draft.offerImage
  if (!file) return null
  const source = draft.editorImageSource
  if (source === 'partner' || source === 'generated' || source === 'library') return { file, source }

  // Older drafts only recorded the variant counter and the names assigned when applying a creative.
  if (draft.creativeVariant && file.type === 'image/png') {
    if (/^креатив-[1-9]\d*\.png$/.test(file.name)) return { file, source: 'generated' }
    if (Object.values(creativeCatalog).some(group => group.files.includes(file.name))) return { file, source: 'library' }
  }
  return { file, source: 'partner' }
}

export function campaignStage(requested: string | undefined, draft: StoredCampaignDraft) {
  const ready = campaignAllowedStage(draft)
  const allowed = Math.min(ready === 4 && draft.submitted ? 5 : ready, draft.reached)
  const index = campaignStages.findIndex(stage => stage === (requested === 'preview' ? 'success' : requested))
  return index >= 0 ? Math.min(index, allowed) : Math.min(draft.stage, allowed)
}

function validEditorImage(file: unknown): file is File {
  return file instanceof File && file.size <= 5 * 1024 * 1024 &&
    ['image/png', 'image/jpeg', 'image/webp', 'image/avif'].includes(file.type)
}

export function restoreCampaignDraft(draft: CampaignDraft): StoredCampaignDraft {
  const values: Record<string, unknown> = draft
  const {
    manualSteps, bySite, contactEmailInput, emailCheck, syncId, submitted, registeredAddress,
    creativeVariant, artworkImage, editorImage, editorImageSource, editorLayout, offerCutout,
    keepOriginalImage, logoWebsite, skippedLogoWebsite,
  } = values
  const restored: StoredCampaignDraft = { ...draft }
  if (Array.isArray(manualSteps) && manualSteps.every(
    (step: unknown): step is number => typeof step === 'number' && Number.isInteger(step) && step >= 1 && step <= 3,
  )) restored.manualSteps = manualSteps
  else delete restored.manualSteps
  if (typeof bySite === 'boolean') restored.bySite = bySite
  else delete restored.bySite
  if (typeof contactEmailInput === 'string' && contactEmailInput.length <= 254) restored.contactEmailInput = contactEmailInput
  else delete restored.contactEmailInput
  if (emailCheck && typeof emailCheck === 'object' && 'email' in emailCheck &&
    typeof emailCheck.email === 'string' && normalizeCampaignEmail(emailCheck.email)) restored.emailCheck = { email: emailCheck.email }
  else delete restored.emailCheck
  if (typeof syncId !== 'string') delete restored.syncId
  if (typeof submitted !== 'boolean') delete restored.submitted
  if (typeof registeredAddress !== 'string') delete restored.registeredAddress
  if (typeof creativeVariant !== 'number' || !Number.isSafeInteger(creativeVariant) ||
    creativeVariant < 0 || creativeVariant >= 1_000_000) delete restored.creativeVariant
  if (!validEditorImage(artworkImage)) delete restored.artworkImage
  if (editorImage !== null && !validEditorImage(editorImage)) delete restored.editorImage
  if (editorImageSource !== 'partner' && editorImageSource !== 'generated' && editorImageSource !== 'library') delete restored.editorImageSource
  if (editorLayout !== 'split' && editorLayout !== 'photo' && editorLayout !== 'text') delete restored.editorLayout
  if (!validEditorImage(offerCutout) || offerCutout.type !== 'image/png') delete restored.offerCutout
  if (typeof keepOriginalImage !== 'boolean') delete restored.keepOriginalImage
  if (typeof logoWebsite !== 'string') delete restored.logoWebsite
  if (typeof skippedLogoWebsite !== 'string') delete restored.skippedLogoWebsite
  // До появления подтверждения четвёртый этап был экраном успешной отправки.
  if (restored.submitted && restored.stage === 4) return { ...restored, stage: 5, reached: 5 }
  return restored
}

let database: Promise<IDBDatabase> | undefined
function openDatabase() {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('med-campaign-draft', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('drafts')
    request.onsuccess = () => { resolve(request.result); }
    request.onerror = () => { database = undefined; reject(request.error ?? new Error('Не удалось открыть хранилище черновика')) }
    request.onblocked = () => { database = undefined; reject(new Error('Draft storage is blocked')) }
  })
}

export async function loadCampaignDraft(): Promise<StoredCampaignDraft> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const request = db.transaction('drafts').objectStore('drafts').get('v4')
    request.onsuccess = () => {
      const value: unknown = request.result
      if (value === undefined) { resolve(emptyCampaignDraft()); return }
      if (!isCampaignDraft(value)) { reject(new Error('Некорректный черновик')); return }
      resolve(restoreCampaignDraft(value))
    }
    request.onerror = () => { reject(request.error ?? new Error('Не удалось прочитать черновик')); }
  })
}

export async function saveCampaignDraft(draft: StoredCampaignDraft) {
  const db = await openDatabase()
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('drafts', 'readwrite')
    transaction.objectStore('drafts').put(draft, 'v4')
    transaction.oncomplete = () => { resolve(); }
    transaction.onabort = () => { reject(transaction.error ?? new Error('Не удалось сохранить черновик')); }
    transaction.onerror = () => { reject(transaction.error ?? new Error('Не удалось сохранить черновик')); }
  })
}
