import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { utils, write, type CellObject } from 'xlsx'
import { readOfficeFile } from '../src/contract-office.worker.ts'
import { extractRequisites } from '../shared/extract-requisites.ts'

const expected = {
  inn: '7707083893',
  details: {
    legalName: 'ООО «Ромашка»',
    legalAddress: 'г. Москва, ул. Цветочная, д. 17',
    kpp: '007801001',
    account: '01234567890123456789',
  },
}

for (const format of ['doc', 'docx']) {
  void test(`извлекает реквизиты из таблицы ${format.toUpperCase()}`, async () => {
    const name = `contract-requisites.${format}`
    const bytes = await readFile(new URL(`./fixtures/${name}`, import.meta.url))
    const { text, scan } = await readOfficeFile(new File([bytes], name))
    assert.deepEqual(extractRequisites(text), expected)
    assert.equal(scan, undefined)
  })
}

for (const format of ['xls', 'xlsx'] as const) {
  void test(`сохраняет ведущие нули и полный номер счёта в ${format.toUpperCase()}`, async () => {
    const sheet = utils.aoa_to_sheet([
      [expected.details.legalName],
      ['ИНН', Number(expected.inn)],
      ['КПП', Number(expected.details.kpp)],
      ['Расчётный счёт', expected.details.account],
      ['Юридический адрес', expected.details.legalAddress],
      ['Корреспондентский счёт', 30101810000000000000],
    ])
    const kpp = sheet.B3 as CellObject
    kpp.z = '000000000'
    const book = utils.book_new(sheet, 'Реквизиты')
    const bytes = write(book, { type: 'array', bookType: format, compression: true }) as ArrayBuffer
    const { text, scan } = await readOfficeFile(new File([bytes], `реквизиты.${format}`))
    assert.deepEqual(extractRequisites(text), expected)
    assert.equal(scan, undefined)
  })
}

void test('читает ФИО и должность подписанта из отдельных строк карточки Excel', async () => {
  const signer = 'Тестов Тест Тестович'
  const fields = [
    ['Наименование компании', expected.details.legalName],
    ['ИНН', expected.inn],
    ['КПП', expected.details.kpp],
    ['ОГРН', '1027700132195'],
    ['Юридический адрес', expected.details.legalAddress],
    ['ФИО подписанта', signer],
    ['Должность подписанта', 'Директор'],
    ['Банк', 'АО Тестовый банк'],
    ['БИК', '044525225'],
    ['Расчётный счёт', expected.details.account],
    ['Корреспондентский счёт', '30101810000000000001'],
    ['Система налогообложения', 'УСН'],
  ]
  for (const role of ['Директор', 'Генеральный директор филиала', '']) {
    fields[6][1] = role
    const book = utils.book_new(utils.aoa_to_sheet(fields), 'Реквизиты')
    const bytes = write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
    const { text } = await readOfficeFile(new File([bytes], 'карточка.xlsx'))
    const requisites = extractRequisites(text)
    assert.equal(requisites.inn, expected.inn)
    assert.equal(requisites.details.signer, signer)
    assert.equal(requisites.details.signerRole, role || undefined)
  }
})

void test('читает видимый ИНН и пропускает скрытые реквизиты в XLSX', async () => {
  const sheet = utils.aoa_to_sheet([
    ['ИНН', expected.inn, 'КПП', '999999999'],
    ['ИНН', '0000000018'],
  ])
  sheet['!rows'] = [{}, { hidden: true }]
  sheet['!cols'] = [{}, {}, { hidden: true }, { hidden: true }]
  const book = utils.book_new(sheet, 'Реквизиты')
  utils.book_append_sheet(book, utils.aoa_to_sheet([['ИНН', '0000000018']]), 'Архив')
  utils.book_set_sheet_visibility(book, 'Архив', 1)
  const bytes = write(book, { type: 'array', bookType: 'xlsx', cellStyles: true }) as ArrayBuffer
  const { text } = await readOfficeFile(new File([bytes], 'реквизиты.xlsx'))
  assert.deepEqual(extractRequisites(text), { inn: expected.inn, details: {} })
})

void test('читает видимый ИНН и пропускает скрытые реквизиты в XLS', async () => {
  // The legacy XLS writer in SheetJS does not write hidden rows.
  const name = 'contract-hidden-requisites.xls'
  const bytes = await readFile(new URL(`./fixtures/${name}`, import.meta.url))
  const { text } = await readOfficeFile(new File([bytes], name))
  assert.deepEqual(extractRequisites(text), { inn: expected.inn, details: {} })
})

for (const { format, mime } of [
  { format: 'docx', mime: 'image/png' },
  { format: 'xlsx', mime: 'image/jpeg' },
]) {
  void test(`находит части пакета со сканом в ${format.toUpperCase()}`, async () => {
    const name = `contract-scan.${format}`
    const bytes = await readFile(new URL(`./fixtures/${name}`, import.meta.url))
    const { text, scan } = await readOfficeFile(new File([bytes], name))
    assert.equal(extractRequisites(text).inn, '')
    assert.equal(scan?.format, format)
    assert.deepEqual(Object.values(scan.images).map(image => image.type), [mime])
    assert.ok(Object.keys(scan.xml).some(path => path.endsWith('.rels')))
  })
}

void test('отклоняет файл с подменённым расширением', async () => {
  await assert.rejects(readOfficeFile(new File(['ИНН 7707083893'], 'карточка.xlsx')), /проверьте формат/i)
})
