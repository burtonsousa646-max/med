import { randomUUID } from 'node:crypto'
import {
  DraftStatus,
  ProfileField,
} from '@platform/contracts/campaign-launcher/v1/campaign_launcher'
import { expect, it } from 'vitest'
import { snapshot } from './mapping.ts'

it('004 R3.1 — преобразует статус и защищённые поля без служебных данных protobuf', () => {
  const point = { name: 'Точка', address: 'Москва', salesPointId: randomUUID() }
  const business = {
    inn: '',
    phone: '',
    offerAccepted: false,
    locations: [{ ...point, _salesPointId: 'salesPointId' }],
    _offerAccepted: 'offerAccepted',
  }
  const proposal = { regionIds: [], discountPercent: 0, _discountPercent: 'discountPercent' }
  const id = randomUUID(),
    authorId = randomUUID()
  const result = snapshot({
    id,
    authorId,
    revision: 3,
    status: DraftStatus.DRAFT_STATUS_CHANGES_REQUIRED,
    lockedFields: [ProfileField.PROFILE_FIELD_CUSTOMER_NAME, ProfileField.PROFILE_FIELD_EMAIL],
    business,
    proposal,
  })
  expect(result).toEqual({
    id,
    authorId,
    revision: 3,
    status: 'changes_required',
    lockedFields: ['customer_name', 'email'],
    business: { inn: '', phone: '', offerAccepted: false, locations: [point] },
    proposal: { regionIds: [], discountPercent: 0 },
  })
})
