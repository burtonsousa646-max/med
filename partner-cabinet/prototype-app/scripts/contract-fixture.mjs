import {execFileSync} from 'node:child_process'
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
