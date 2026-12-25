import { partnerFields, partnerFieldKeys, type PartnerDetails } from './partner-details.ts'

export type ContractAttachment = { name:string; type:'application/pdf'|'image/png'|'image/jpeg'; base64:string }
export type ContractOperator = Required<Pick<PartnerDetails,
  'signer'|'signerRole'|'bank'|'bik'|'account'|'correspondentAccount'>>

export const demoContractOperator:ContractOperator={
  signer:'Образцов Алексей Иванович',signerRole:'Представитель оператора (демоверсия)',
  bank:'Тестовый банк оператора',bik:'000000000',
  account:'40702810000000000002',correspondentAccount:'30101810000000000002',
}

export type ContractRecord = {
  id:string; inn:string; email:string; company:string; details:PartnerDetails; createdAt:number; signedAt:number|null;
  signedBy:string|null; sentAt:number|null; version:number; attachmentName:string|null; submissionId:string|null
  signedCopyName?:string|null; signedCopyAt?:number|null
  partnerIsRightsHolder?:boolean
  reusable?:boolean
  reused?:boolean
}
export const contractTemplate='invitation-v4-partner'
export const contractFileLimit=3*1024*1024
export function requiredContractFields(inn:string):(keyof PartnerDetails)[] {
  const required: (keyof PartnerDetails)[] = ['legalName','kpp','ogrn','legalAddress','signer','signerRole','bank','bik','account','correspondentAccount','taxSystem']
  return required.filter(key=>inn.length!==12 || (key!=='kpp' && key!=='signerRole'))
}

export async function buildContractPdf(template:Uint8Array,fontBytes:Uint8Array,record:ContractRecord,operator:ContractOperator|null,attachment?:ContractAttachment) {
  const [{PDFDocument,PageSizes,rgb},fontkit]=await Promise.all([import('pdf-lib'),import('@pdf-lib/fontkit')])
  const doc=await PDFDocument.load(template,{updateMetadata:false})
  if (doc.getPageCount()!==17) throw new Error('Проверьте шаблон договора V.4.')
  doc.registerFontkit(fontkit.default)
  const font=await doc.embedFont(fontBytes,{subset:true})
  const date=new Date(record.createdAt)
  doc.setCreationDate(date)
  doc.setModificationDate(date)
  doc.setTitle('Договор оказания услуг лидогенерации · '+record.id+' · версия '+String(record.version))
  const {details, inn}=record
  const company=details.legalName || record.company
  const registration=inn.length===12 ? 'ОГРНИП' : 'ОГРН'
  const representative=[details.signerRole,details.signer].filter(Boolean).join(', ')
  const operatorName='Публичное акционерное общество «Вымпел-Коммуникации»'
  const ink=rgb(.15,.18,.23)

  function wrapped(text:string,size:number,width:number) {
    const lines:string[]=[]
    let line=''
    for(const word of text.trim().split(/\s+/u)){
      if(line && font.widthOfTextAtSize(line+' '+word,size)>width){lines.push(line);line=''}
      if(line)line+=' '
      if(font.widthOfTextAtSize(word,size)<=width) line+=word
      else for(const ch of word){
        if(line && font.widthOfTextAtSize(line+ch,size)>width){lines.push(line);line=''}
        line+=ch
      }
    }
    if(line)lines.push(line)
    return lines
  }

  // Границы областей в V.4 проверяет scripts/prepare-contract-template.py.
  const act=doc.getPage(9), offer=doc.getPage(15)
  function fill(page:typeof act, rows:string[], x:number, top:number, width:number, bottom:number, preferred:number) {
    for(let size=preferred;size>=7;size-=0.5) {
      const blocks=rows.map(text=>wrapped(text,size,width))
      const step=size+(size===7?1:2)
      const space=size===7?0:size/2
      const height=blocks.reduce((h,lines)=>h+lines.length*step+space,0)-space
      if(height>top-bottom)continue
      let y=top-size
      for(const lines of blocks){
        for(const text of lines){
          page.drawText(text,{x,y,font,size,color:ink})
          y-=step
        }
        y-=space
      }
      return
    }
    throw new Error('Реквизиты не помещаются в поля формы V.4.')
  }

  // Это форма будущего акта. Номера, даты, МЧД, период и суммы в ней не заполняем.
  fill(act,[
    company+(inn.length===12?', именуемый':', именуемое')+' в дальнейшем «Заказчик», в лице представителя ('+representative+
      '), действующего(ей) на основании '+(details.signerAuthority||'__________')+', с одной стороны, и',
    operatorName+' (ПАО «ВымпелКом»), в дальнейшем именуемое «Исполнитель», в лице '+
      (operator?'('+operator.signerRole+', '+operator.signer+')':'_____________________')+
      ', действующего на основании МЧД № ______________________, действительной с _____________ г. по __________________ г., '+
      'с другой стороны, согласно Договору, составили настоящий Акт об оказании услуг о нижеследующем:',
  ],50,611,502,402,11)
  fill(act,[wrapped(company,9,220).length<=2?company:'ИНН '+inn,details.signer||'__________'],63,206,220,149,9)
  fill(act,['ПАО «ВымпелКом»',operator?.signer||'________________'],305,206,230,149,9)

  // Оферту направляет заказчик. Данные исполнителя не подставляются в его поля.
  const phone=details.contactPhone||'—'
  fill(offer,[
    'Наименование (полное/сокращенное с указанием организационно-правовой формы): '+company,
    'Юридический адрес: '+(details.legalAddress||'—'),
    'Почтовый адрес: '+(details.postalAddress||'—'),
    'Тел: '+phone,
    registration+' '+(details.ogrn||'—'),
    'ИНН / КПП '+inn+' / '+(inn.length===12?'—':details.kpp||'—'),
    'ОКВЭД '+(details.okved||'—'),
    'ОКПО '+(details.okpo||'—')+'     ОКТМО '+(details.oktmo||'—'),
    'телефон: '+phone,
    'Р/с '+(details.account||'—')+' в '+(details.bank||'—'),
    'К/с '+(details.correspondentAccount||'—')+'     БИК '+(details.bik||'—'),
    'Является ли Заказчик плательщиком НДС: '+(details.vat||'—')+' (если нет, указать основания для освобождения).',
  ],48,410,732,44,11)

  // Отдельный лист с реквизитами не меняет ни порядок, ни текст приложений V.4.
  let insertAt=0
  let page=doc.insertPage(insertAt++,PageSizes.A4)
  let y=785
  const reference='Документ '+record.id+', версия '+String(record.version)+'. ИНН заказчика '+inn
  function ensureSpace(height:number){
    if(y-height>=54)return
    page=doc.insertPage(insertAt++,PageSizes.A4)
    page.drawText(reference,{x:50,y:785,font,size:10,color:ink})
    y=755
  }
  function paragraph(value:string,size=11,after=3){
    for(const text of wrapped(value,size,page.getWidth()-100)){
      ensureSpace(size+3)
      page.drawText(text,{x:50,y,font,size,color:ink})
      y-=size+3
    }
    y-=after
  }
  paragraph('Реквизиты и подписи сторон',18,8)
  paragraph('Договор оказания услуг лидогенерации',14,8)
  paragraph(reference,10)
  paragraph('Дата формирования: '+date.toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'}),10,14)
  paragraph('Заказчик',15,9)
  paragraph(company)
  paragraph('ИНН: '+inn+', '+registration+': '+(details.ogrn||'—')+(inn.length===10?', КПП: '+(details.kpp||'—'):''))
  paragraph('Электронная почта: '+record.email)
  for(const key of partnerFieldKeys){
    const value=details[key]
    if(key==='okved'){
      const codes=(['okved','okpo','oktmo'] as const).flatMap(k=>details[k]?[partnerFields[k].label+': '+details[k]]:[])
      if(codes.length)paragraph(codes.join(', '))
    }else if(value && !['legalName','kpp','ogrn','okpo','oktmo'].includes(key))paragraph(partnerFields[key].label+': '+value)
  }
  if(attachment)paragraph('Приложены реквизиты: '+attachment.name)
  const signatures:[string,number,number][]=[
    ['Подпись заказчика ____________________     Дата ______________',11,18],
    ['Исполнитель — ПАО «ВымпелКом»',15,9],
    [operatorName,11,5],
    ['ИНН 7713076301, КПП 997750001, ОГРН 1027700166636',11,5],
    ['Адрес: 127083, Россия, г. Москва, ул. 8 Марта, д. 10, строение 14',11,5],
    ['Электронная почта: beepartners@beeline.ru',11,5],
    [operator?'Банк: '+operator.bank+', БИК '+operator.bik:'Банк _________________________________  БИК __________________',11,5],
    ['Расчётный счёт '+(operator?.account||'________________________'),11,5],
    ['Корреспондентский счёт '+(operator?.correspondentAccount||'________________________'),11,5],
    [operator?.signerRole ?? 'Должность ______________________________________________',11,5],
    [operator?.signer ?? 'ФИО ___________________________________________________',11,12],
    ['Подпись исполнителя ____________________     Дата ______________',11,12],
  ]
  ensureSpace(signatures.reduce((height,[text,size,after])=>
    height+wrapped(text,size,page.getWidth()-100).length*(size+3)+after,12))
  y-=12
  for(const [text,size,after] of signatures)paragraph(text,size,after)
  if(attachment) {
    const bytes=Uint8Array.from(atob(attachment.base64),ch=>ch.charCodeAt(0))
    if (attachment.type==='application/pdf') {
      const annex=await PDFDocument.load(bytes)
      if (!annex.getPageCount() || annex.getPageCount()>40)throw new Error('Проверьте количество страниц приложения')
      for(const p of await doc.copyPages(annex,annex.getPageIndices()))doc.addPage(p)
    } else {
      const img=attachment.type==='image/png'?await doc.embedPng(bytes):await doc.embedJpg(bytes)
      const sheet=doc.addPage(PageSizes.A4), bounds=img.scaleToFit(sheet.getWidth()-60,sheet.getHeight()-60)
      sheet.drawImage(img,{x:(sheet.getWidth()-bounds.width)/2,y:(sheet.getHeight()-bounds.height)/2,...bounds})
    }
  }
  return doc.save()
}
