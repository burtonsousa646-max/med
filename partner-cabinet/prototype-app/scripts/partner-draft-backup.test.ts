import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { clearBackup, localDraft, localDraftRows, recoverDraft, syncBackup } from '../src/screens/partner-draft-backup.ts'

const id = 'a9108039-104b-4be4-a410-46c773025721'
const owner = { email: 'partner@example.test', profile: { inn: '7707083893', company: 'Тест', addr: '' } }
const data = (code: string) => ({
  promo: { code, off: '10', cond: 'На первый заказ', site: '', till: '2027-01-10' },
  step: 1, adReviewed: false, audienceReviewed: false, sourceReady: true,
})
const saved = JSON.stringify(data('START10'))
const latest = JSON.stringify(data('SALE90'))

beforeEach(() => {
  const values = new Map<string, string>()
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    get length() { return values.size },
    key: (i: number) => [...values.keys()][i] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  } })
})

void test('Откат до автосохранения не возвращает отменённый промокод после перезагрузки', () => {
  const server = { version: 5, data: data('START10'), updatedAt: 123 }
  syncBackup(owner, id, { version: 5, saved, latest })
  assert.equal(recoverDraft(owner, id, server)?.promo.code, 'SALE90')
  syncBackup(owner, id, { version: 5, saved, latest: saved })
  assert.equal(recoverDraft(owner, id, server)?.promo.code, 'START10')
  assert.deepEqual(localDraftRows(owner), [])
})

void test('Откат при незавершённом запросе остаётся до сохранения актуальной версии', () => {
  syncBackup(owner, id, { version: 5, saved, latest: saved }, true)
  assert.equal(localDraft(owner, id)?.data.promo.code, 'START10')
  syncBackup(owner, id, { version: 6, saved: latest, latest: saved })
  assert.equal(recoverDraft(owner, id, { version: 6, data: data('SALE90'), updatedAt: 123 })?.promo.code, 'START10')
  syncBackup(owner, id, { version: 7, saved, latest: saved })
  assert.equal(localDraft(owner, id), undefined)
})

void test('До первого сохранения локальный черновик доступен владельцу в текущей организации', () => {
  syncBackup(owner, id, { version: 0, saved: '', latest })
  assert.equal(recoverDraft(owner, id, null)?.promo.code, 'SALE90')
  assert.deepEqual(localDraftRows(owner), [{ id, code: 'SALE90', title: 'На первый заказ', step: 1, updatedAt: 0 }])
  for (const other of [
    { ...owner, email: 'other@example.test' },
    { ...owner, profile: { ...owner.profile, inn: '7736207543' } },
  ]) {
    assert.deepEqual(localDraftRows(other), [])
    assert.equal(recoverDraft(other, id, null), undefined)
  }
  assert.equal(recoverDraft(owner, id, {version: 1, data: data('NEWER'), updatedAt: 234})?.promo.code, 'NEWER')
  clearBackup(owner.email, id)
  assert.equal(localDraft(owner, id), undefined)
})

void test('При переполнении хранилища устаревшие правки не возвращаются', () => {
  syncBackup(owner, id, { version: 0, saved: '', latest })
  sessionStorage.setItem = () => { throw new Error('Нет места') }
  assert.equal(syncBackup(owner, id, { version: 0, saved: '', latest: saved }), false)
  assert.deepEqual(localDraftRows(owner), [])
})
