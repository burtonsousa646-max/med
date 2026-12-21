import { expect, it } from 'vitest'
import { submissionErrors } from './decision.ts'
import type { DraftView } from './draft.types.ts'

const row: DraftView = {
  id: 'id',
  authorId: 'author',
  status: 'draft',
  lockedFields: [],
  revision: 1,
  contentRevision: 1,
  business: {
    inn: '0123456789',
    email: 'user@example.test',
    customerName: 'Партнёр',
    industry: 'Услуги',
    phone: '+7 (999) 123-45-67',
    offerAccepted: true,
    city: 'Москва',
    locations: [],
  },
  proposal: { channel: 'online', activationUrl: 'https://example.test/x', regionIds: [] },
}

it('R4.1–6 — возвращает все нарушения без значений полей', () => {
  expect(submissionErrors(row)).toEqual({})
  expect(
    submissionErrors({
      ...row,
      business: {
        inn: '123',
        phone: '123',
        email: 'a@b',
        website: 'http://localhost',
        locations: [],
      },
    }),
  ).toEqual({
    'business.inn': 'invalid',
    'business.phone': 'invalid',
    'business.email': 'invalid',
    'business.website': 'invalid',
    'business.offerAccepted': 'required',
    'business.customerName': 'required',
    'business.city': 'required',
    'business.industry': 'required',
  })
})
it('R4.7–9 — ссылка и точки зависят от канала', () => {
  const proposal = { ...row.proposal, channel: 'offline' }
  expect(submissionErrors({ ...row, proposal })).toEqual({ 'business.locations': 'required' })
  const business = { ...row.business, locations: [{ name: ' ', address: '' }] }
  expect(submissionErrors({ ...row, business, proposal })).toEqual({
    'business.locations.0.name': 'required',
    'business.locations.0.address': 'required',
    'business.locations.0.salesPointId': 'required',
  })
  expect(submissionErrors({ ...row, business })).toEqual({})
  for (const activationUrl of [
    '',
    'ftp://example.test',
    'http://127.0.0.1',
    'https://user@example.test',
  ])
    expect(submissionErrors({ ...row, proposal: { ...row.proposal, activationUrl } })).toEqual({
      'proposal.activationUrl': 'invalid',
    })
})
