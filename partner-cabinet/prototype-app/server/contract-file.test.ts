import {test} from 'node:test'
import assert from 'node:assert/strict'
import {extractRequisites} from '../shared/extract-requisites.ts'
import {parsePartnerDetails,partnerFieldError} from '../shared/partner-details.ts'
import {validPartnerDraft,type ContractInput} from '../shared/partner-campaign-draft.ts'

void test('Russian requisites are read by label and ambiguous identifiers are left for review',()=>{
  const text='ООО «Тест»\nИНН 0000000018  КПП 770101001\nРасчётный счёт: 40702810000000000001\nК/с: 30101810000000000001\nБИК 044525225\nСистема налогообложения: УСН'
  assert.deepEqual(extractRequisites(text),{inn:'0000000018',details:{legalName:'ООО «Тест»',kpp:'770101001',bik:'044525225',account:'40702810000000000001',correspondentAccount:'30101810000000000001',taxSystem:'УСН'}})
  assert.deepEqual(extractRequisites(text+'\nИНН 7707083893'),{inn:'',details:{}})
  assert.equal(extractRequisites(text+'\nБИК 999999999').details.bik,undefined)
  assert.equal(extractRequisites('ИНН: 0000000000').inn,'')
})

void test('OCR line breaks and tabular fields are read together', () => {
  const text = [
    '| Полное фирменное',
    'наименование | ООО «Тест» |',
    '| ИНН/КПП | 00 00\u202f00 00 18 / 770 101 001 |',
    '| Юридический адрес | Москва, ул. Тестовая, д. 1 |',
    '| Расчётный',
    'счёт | 40702 810 00',
    '0000000001 |',
    '| Наименование банка | АО «Банк Тест» | БИК | 044\u00a0525\u00a0225 |',
    '| Корр. счёт | 30101 810 0000 0000 0001 |',
  ].join('\r\n')
  assert.deepEqual(extractRequisites(text), {
    inn: '0000000018',
    details: {
      legalName: 'ООО «Тест»', kpp: '770101001', legalAddress: 'Москва, ул. Тестовая, д. 1',
      account: '40702810000000000001', bank: 'АО «Банк Тест»', bik: '044525225',
      correspondentAccount: '30101810000000000001',
    },
  })
})

void test('bank identifiers and names do not replace company fields', () => {
  const text = [
    'ООО «Тест»',
    'ИНН 0000000019',
    'ИНН организации 0000000018',
    'КПП 770101001',
    'Наименование банка',
    'АО «Банк Тест»',
    'ИНН банка 7707083893',
    'КПП банка 770001001',
    'Банковские реквизиты',
    'ИНН 7707083893 КПП 770001001',
    'БИК 044525225',
  ].join('\n')
  assert.deepEqual(extractRequisites(text), {
    inn: '0000000018',
    details: { legalName: 'ООО «Тест»', kpp: '770101001', bank: 'АО «Банк Тест»', bik: '044525225' },
  })
})

void test('entrepreneur identifiers and incomplete numbers are checked before filling', () => {
  const text = [
    'ИП Тестов Тест Тестович',
    'ИНН: 500 100 73',
    '2259',
    'КПП 770101001',
    'ОГРН 1234567890123',
    'Расчётный счёт 407028100000000000010',
    'К/с: 3010181000000000000',
  ].join('\n')
  assert.deepEqual(extractRequisites(text), {
    inn: '500100732259',
    details: { legalName: 'ИП Тестов Тест Тестович' },
  })
})

void test('whitespace-separated INN and KPP share a table cell', () => {
  const text = 'ИНН / КПП\t00 00 00 00 18\t770 101 001\nР/с.: 40702810000000000001'
  assert.deepEqual(extractRequisites(text), {
    inn: '0000000018',
    details: { kpp: '770101001', account: '40702810000000000001' },
  })
  assert.deepEqual(extractRequisites('Банковские реквизиты\nАО «Тест»\nИНН 0000000018'), {
    inn: '', details: {},
  })
})

void test('labels printed in the offer and mixed-script OCR keep their values intact', () => {
  const raw = 'ИHН: 7707083893\nЮридический адрес / адрес регистрации: Москва\nОснование полномочий (устав, доверенность): Устав'
  assert.deepEqual(extractRequisites(raw), {
    inn: '7707083893', details: {legalAddress:'Москва', signerAuthority:'Устав'},
  })
})

void test('Word card places holder identifiers before the servicing bank in banking details', () => {
  const text = ['Полное наименование организации', 'ООО Тест', 'Контактный телефон', '8 (495) 123-45-67', 'Банковские реквизиты',
    'Идентификационный номер (ИНН)', '0000000018', 'КПП', '770101001', 'Номер расчетного счета',
    '40702810000000000001', 'Полное наименование банка', 'АО Тестовый банк', 'ИНН', '7707083893',
    'Банковский идентификационный (БИК)', '044525225', 'Коды по ОКВЭД', '12.34',
    'Код по ОКПО', '12345678', 'Код ОКТМО', '87654321', 'ОГРН', '1027700132195'].join('\n\n')
  assert.deepEqual(extractRequisites(text), {inn:'0000000018',details:{legalName:'ООО Тест', contactPhone:'8 (495) 123-45-67', kpp:'770101001',
    ogrn:'1027700132195', account:'40702810000000000001', bank:'АО Тестовый банк', bik:'044525225'}})
})

void test('Черновик хранит незавершённый ввод, но не подтверждает реквизиты из файла другой компании',()=>{
  const valid=(contractInput:ContractInput)=>validPartnerDraft({
    promo:{code:'TEST10',off:'10',cond:'',site:'',till:'2027-01-10'},
    step:3,adReviewed:true,audienceReviewed:true,sourceReady:true,contractInput,
  })
  const inn='0000000018',fileSource={name:'Карта.xlsx',inn:'7707083893'}
  assert.ok(valid({method:'inn',inn:'А'+inn,manual:{inn:'123',fields:{account:'0'.repeat(21)}}}))
  assert.ok(valid({method:'file',inn,fileSource}))
  assert.equal(valid({method:'file',inn,confirmedInn:inn,fileSource}),false)
  assert.equal(valid({method:'inn',inn:'1'.repeat(65)}),false)
  assert.equal(valid({method:'manual',manual:{inn,fields:{account:'1'.repeat(2001)}}}),false)
  assert.ok(valid({method:'inn',inn,confirmedInn:inn,beforeEdit:{partnerIsRightsHolder:false,fields:{bank:'Тест'}}}))
})

void test('Номер регистрации зависит от типа компании, скрытый КПП не блокирует ИП',()=>{
  const company='0000000018',ip='000000004277',ogrn='1027700132195',ogrnip='315000000000001'
  assert.equal(partnerFieldError('ogrn',ogrn,company,true),'')
  assert.equal(partnerFieldError('ogrn',ogrnip,ip,true),'')
  assert.ok(partnerFieldError('ogrn',ogrn,ip,true))
  assert.ok(partnerFieldError('ogrn',ogrnip,company,true))
  assert.deepEqual(parsePartnerDetails({kpp:'старое значение',ogrn:ogrnip,contactPhone:' '},ip),{ogrn:ogrnip})
  assert.throws(()=>parsePartnerDetails({kpp:'старое значение',ogrn},company))
  assert.throws(()=>parsePartnerDetails({contactPhone:'абв'},company))
  assert.equal(partnerFieldError('bank',' '.repeat(8),company,true),'Заполните поле.')
})
