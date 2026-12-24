import assert from 'node:assert/strict'
import test from 'node:test'
import { parsePartnerDetails, partnerFieldError } from '../shared/partner-details.ts'

const inn = '0000000018'

void test('TC20 / R7.8. Дополнительные реквизиты остаются необязательными и сохраняются при вводе', () => {
  assert.deepEqual(parsePartnerDetails({ legalName: 'ООО «Пример»' }, inn), { legalName: 'ООО «Пример»' })
  const optional = {
    postalAddress: '123456, Москва, а/я 1',
    okved: '62.01',
    okpo: '0012345678',
    oktmo: '01234567890',
    vat: 'Освобождение по статье 145 НК РФ',
  }
  assert.deepEqual(parsePartnerDetails(optional, inn), optional)
})

void test('TC20 / R7.8. ОКПО и ОКТМО допускают коды разной длины', () => {
  assert.equal(partnerFieldError('okpo', '00123456', inn), '')
  assert.equal(partnerFieldError('oktmo', '00123456', inn), '')
  assert.throws(() => parsePartnerDetails({ okpo: '123456789' }, inn))
  assert.throws(() => parsePartnerDetails({ oktmo: '1234567890' }, inn))
  assert.throws(() => parsePartnerDetails({ okved: '6201' }, inn))
})
