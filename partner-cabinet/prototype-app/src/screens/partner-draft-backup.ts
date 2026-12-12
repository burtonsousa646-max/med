import type { MvpSession } from '../../shared/mvp-promo.ts'
import { validPartnerDraft, type DraftSummary, type SavedPartnerDraft } from '../../shared/partner-campaign-draft.ts'

const keyFor = (email: string, id: string) => 'partner-draft/' + email + '/' + id

export function clearBackup(email: string, id: string) {
  try { sessionStorage.removeItem(keyFor(email, id)) } catch { /* Хранилище недоступно. */ }
}

type Snapshot = { saved: string; latest: string; version: number }

export function syncBackup(session: MvpSession, id: string, state: Snapshot, inFlight = false) {
  // При быстром откате правки запрос не уйдёт, поэтому прежнюю копию нужно убрать сразу.
  // Во время запроса сервер ещё может принять предыдущую версию.
  if (!inFlight && state.latest === state.saved) {
    clearBackup(session.email, id)
    return false
  }
  try {
    const data: unknown = JSON.parse(state.latest)
    sessionStorage.setItem(keyFor(session.email, id), JSON.stringify({
      version: state.version, inn: session.profile?.inn, data,
    }))
    return true
  } catch {
    // При переполнении браузер оставляет в ячейке старое значение.
    clearBackup(session.email, id)
    return false
  }
}

export function localDraft(session: MvpSession, id: string): (SavedPartnerDraft & { offline: true }) | undefined {
  try {
    const item: unknown = JSON.parse(sessionStorage.getItem(keyFor(session.email, id)) ?? 'null')
    if (!item || typeof item !== 'object' || ('inn' in item && item.inn && item.inn !== session.profile?.inn) ||
      !('version' in item) || typeof item.version !== 'number' || !Number.isSafeInteger(item.version) || item.version < 0 ||
      !('data' in item) || !validPartnerDraft(item.data)) return
    return { data: item.data, version: item.version, updatedAt: 0, offline: true }
  } catch { return }
}

export function recoverDraft(session: MvpSession, id: string, remote: SavedPartnerDraft | null) {
  const local = localDraft(session, id)
  return local && local.version === (remote?.version ?? 0) ? local.data : remote?.data
}

export function localDraftRows(session: MvpSession) {
  const prefix = keyFor(session.email, '')
  const rows: DraftSummary[] = []
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i)
      if (!key?.startsWith(prefix)) continue
      const id = key.slice(prefix.length)
      if (!/^[a-f0-9-]{36}$/i.test(id)) continue
      const draft = localDraft(session, id)
      if (!draft) continue
      const { promo, step } = draft.data
      rows.push({ id, step, code: promo.code, title: promo.cond, updatedAt: 0 })
    }
  } catch { /* Серверные черновики по-прежнему доступны. */ }
  return rows
}
