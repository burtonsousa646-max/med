import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {demoContractOperator} from '../shared/campaign-contract.ts'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

// Synthetic contract fields for the isolated browser scenarios.
export async function fillMissingContractFields(page) {
  const values={
    'Полное наименование':'ООО Тест', 'КПП':'770101001','ОГРН':'1027700132195','ОГРНИП':'315000000000001',
    'Юридический адрес':'г. Самара, ул. Полевая, 1','Адрес регистрации':'г. Самара, ул. Полевая, 1','ФИО подписанта':'Тестов Иван',
    'Должность подписанта':'Директор','Банк':'Тестовый банк','БИК':'044525225','Расчётный счёт':'40702810000000000001',
    'Корреспондентский счёт':'30101810000000000001',
  }
  const tax=page.getByRole('combobox',{name:'Система налогообложения'})
  if(await tax.filter({hasText:/^Выберите режим$/}).isVisible()){
    await tax.click()
    await page.getByRole('option',{name:'УСН — Упрощённая система',exact:true}).click()
  }
  for(const [name,value] of Object.entries(values)){
    const field=page.getByRole('textbox',{name,exact:true})
    if(await field.isVisible() && !await field.inputValue())await field.fill(value)
  }
}

// TC20 / R7.5–R7.8. Реквизиты, приложения и образец акцепта в готовом PDF.
export function assertContractOperator(pages, operator=demoContractOperator) {
  const name='Публичное акционерное общество «Вымпел-Коммуникации»'
  const sheet=pages.find(text=>text.includes('Подпись заказчика'))
  assert.match(sheet,/Подпись заказчика _+ Дата _+ .*Подпись исполнителя _+ Дата _+/u)
  const section=sheet.split('Исполнитель — ПАО «ВымпелКом»')[1]
  for(const field of [name,'ИНН 7713076301','КПП 997750001','ОГРН 1027700166636',
    '127083, Россия, г. Москва, ул. 8 Марта, д. 10, строение 14','beepartners@beeline.ru',
    operator.bank,'БИК '+operator.bik,'Расчётный счёт '+operator.account,'Корреспондентский счёт '+operator.correspondentAccount,
    operator.signerRole,operator.signer]){
    assert.ok(section.includes(field),'Проверить лист с реквизитами исполнителя')
  }
  const start=pages.findIndex(text=>text.includes('Приглашение делать Оферты'))
  assert.ok(start>0)
  const act=pages[start+9],offer=pages[start+15],acceptance=pages[start+16]
  assert.ok(pages[start+2].includes('Договор оказания услуг лидогенерации'))
  assert.ok(act.includes('Отчетная ведомость'))
  assert.ok(act.includes(operator.signerRole) && act.split(operator.signer).length===3)
  assert.match(act,/МЧД № _+/u)
  assert.ok(pages[start+10].includes('Условия размещения Материалов'))
  assert.ok(pages[start+12].includes('Условия об исполнении требований'))
  assert.ok(pages[start+13].includes('Условия обработки персональных данных'))
  assert.ok(offer.includes('Настоящим Заказчик:') && !offer.includes(operator.account))
  assert.ok(acceptance.includes('ОБРАЗЕЦ АКЦЕПТА') && acceptance.includes('Настоящим ВымпелКом акцептует'))
  assert.ok(!acceptance.includes(operator.signer))
  assert.ok(!pages.join(' ').includes('Форма письма'))
}

// Read the PDF supplied to the partner using the native PDF engine used by the server on each OS.
export async function contractPageText(bytes) {
  const directory=await mkdtemp(join(tmpdir(),'mvp-pdf-text-'))
  try {
    const path=join(directory,'contract.pdf')
    await writeFile(path,bytes)
    const text=process.platform==='darwin'
      ? execFileSync('/usr/bin/swift',['-module-cache-path',join(tmpdir(),'beepartners-swift-modules'),'-e',[
          'import PDFKit',
          'let doc = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1]))!',
          'print((0..<doc.pageCount).map { doc.page(at: $0)?.string ?? "" }.joined(separator: "\\u{000C}"))',
        ].join('\n'),path],{encoding:'utf8'})
      : execFileSync('pdftotext',['-layout',path,'-'],{encoding:'utf8'})
    return text.trimEnd().split('\f').map(page=>page.replace(/\s+/gu,' '))
  } finally {
    await rm(directory,{recursive:true,force:true})
  }
}
