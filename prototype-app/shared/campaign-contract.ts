import { partnerFields, partnerFieldKeys, type PartnerDetails } from './partner-details.ts'

export type ContractAttachment = { name:string; type:'application/pdf'|'image/png'|'image/jpeg'; base64:string }
export type ContractRecord = {
  id:string; inn:string; email:string; company:string; details:PartnerDetails; createdAt:number; signedAt:number|null;
  signedBy:string|null; sentAt:number|null; version:number; attachmentName:string|null; submissionId:string|null
}
export const contractTemplate='oferta_0.1-partner'
export const contractFileLimit=3*1024*1024
export function requiredContractFields(inn:string):(keyof PartnerDetails)[] {
  return partnerFieldKeys.filter(k=>k!=='signerAuthority' && !(inn.length===12 && (k==='kpp'||k==='signerRole')))
}

export async function buildContractPdf(template:Uint8Array,fontBytes:Uint8Array,record:ContractRecord,attachment?:ContractAttachment) {
  const [{PDFDocument,PageSizes,rgb,PDFDict,PDFName,PDFNumber,drawObject,pushGraphicsState,popGraphicsState,translate},fontkit]=await Promise.all([import('pdf-lib'),import('@pdf-lib/fontkit')])
  const doc=await PDFDocument.load(template,{updateMetadata:false})
  doc.registerFontkit(fontkit.default)
  const font=await doc.embedFont(fontBytes,{subset:true})
  const date=new Date(record.createdAt)
  doc.setCreationDate(date)
  doc.setModificationDate(date)
  doc.setTitle('Договор № '+record.id+' · версия '+record.version)

  // In oferta_0.1 the last page of the main terms ends section 11 with the platform website.
  // The remaining three template pages form a separate, conditional trademark letter.
  const termsEnd=doc.getPage(14)
  const trademarkForm=doc.getPage(16), trademarkContinuation=doc.getPage(17)
  const rows:[string,string][]=[['ИНН',record.inn],['Почта',record.email]]
  for(const key of partnerFieldKeys){
    const value=key==='legalName' ? record.details.legalName||record.company : record.details[key]
    if(value)rows.push([partnerFields[key].label,value])
  }

  const ink=rgb(.15,.18,.23)
  function wrapped(text:string,size:number,width:number) {
    const lines:string[]=[]
    let line=''
    for(const word of text.trim().split(/\s+/u)){
      if(line && font.widthOfTextAtSize(line+' '+word,size)>width){lines.push(line);line=''}
      if(line)line+=' '
      for(const ch of word){
        if(line && font.widthOfTextAtSize(line+ch,size)>width){lines.push(line);line=''}
        line+=ch
      }
    }
    if(line)lines.push(line)
    return lines
  }

  // Insert the individual sheet before the public terms; their printed pagination stays intact.
  let insertAt=0
  let page=doc.insertPage(insertAt++,PageSizes.A4)
  let y=785
  function ensureSpace(height:number){
    if(y-height<54){page=doc.insertPage(insertAt++,PageSizes.A4);y=785}
  }
  function paragraph(value:string,size=11,after=5){
    const lines=wrapped(value,size,page.getWidth()-100)
    for(const text of lines){
      ensureSpace(size+3)
      page.drawText(text,{x:50,y,font,size,color:ink})
      y-=size+3
    }
    y-=after
  }
  paragraph('Договор об оказании услуг по привлечению трафика и клиентов',18,10)
  paragraph('Договор № '+record.id,10)
  paragraph('Версия документа: '+record.version+'. Дата формирования: '+date.toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'}),10,12)
  paragraph('Реквизиты и подпись партнёра',15,9)
  for(const [label,value] of rows)paragraph(label+': '+value)
  if(attachment)paragraph('Приложены реквизиты: '+attachment.name)
  ensureSpace(95)
  y-=12
  paragraph('Подпись партнёра ____________________     Дата ______________',11,12)
  paragraph('Далее приведены условия оферты. Письмо по зарегистрированному товарному знаку в приложении № 1 оформляется отдельно при необходимости.',10)

  // Identify the contracting partner inside the offer itself, after the operator's details.
  let bodyRows=rows.map(([label,value])=>label+': '+value)
  const fittingSize=[11,10,9].find(size=>
    bodyRows.reduce((sum,row)=>sum+wrapped(row,size,473).length*(size+3)+4,0)<=640)
  const bodySize=fittingSize??10
  if(!fittingSize){
    bodyRows=[record.details.legalName||record.company, 'ИНН: '+record.inn,
      (record.inn.length===12?'ОГРНИП: ':'ОГРН: ')+(record.details.ogrn??'[___]'),
      'Полные реквизиты приведены в начале договора.']
  }
  let termsY=727
  termsEnd.drawText('Партнёр',{x:65.3,y:termsY,font,size:16,color:ink})
  termsY-=25
  for(const row of bodyRows){
    for(const text of wrapped(row,bodySize,473)){
      termsEnd.drawText(text,{x:65.3,y:termsY,font,size:bodySize,color:ink})
      termsY-=bodySize+3
    }
    termsY-=4
  }

  // Only the partner's identity is known. The rights holder, licence, mark and
  // signature blocks remain the unexecuted choices and blanks from the offer.
  const registration=record.inn.length===12?'ОГРНИП':'ОГРН'
  const party=record.details.legalName||record.company
  const clause='2. Партнер по Оферте: '+party+', '+registration+' '+(record.details.ogrn??'[___]')+
    ', ИНН '+record.inn+', '+(record.details.legalAddress??'[___]')+'. Идентификатор ЛК (при наличии): [___]. '+
    'Заказ / оффер: [___]. Выбрать применимый вариант: Партнер является Правообладателем / '+
    'Партнер использует знак на основании [договор, дата, номер, объем прав и разрешений]. '+
    'Подтверждающие документы прилагаются.'
  const clauseSize=[11,10,9].find(size=>wrapped(clause,size,479).length*(size+3)<=351)??9
  let formY=688
  for(const text of wrapped(clause,clauseSize,479)){
    trademarkForm.drawText(text,{x:65.3,y:formY,font,size:clauseSize,color:ink})
    formY-=clauseSize+3
  }
  let formPage=trademarkForm
  formY-=5
  const blocks=trademarkForm.node.Resources()!.lookup(PDFName.of('XObject'),PDFDict)
  for(const name of blocks.keys().filter(key=>key.asString().startsWith('/OfferBlock')).sort((a,b)=>a.asString().localeCompare(b.asString()))){
    const block=blocks.lookup(name) as import('pdf-lib').PDFStream
    const top=block.dict.lookup(PDFName.of('FirstBaseline'),PDFNumber).asNumber()
    const bottom=block.dict.lookup(PDFName.of('LastBaseline'),PDFNumber).asNumber()
    const height=top-bottom
    if(formY-height<54){
      if(formPage===trademarkContinuation)throw new Error('Текст приложения выходит за границу страницы.')
      formPage=trademarkContinuation
      formY=780
    }
    formPage.pushOperators(pushGraphicsState(),translate(0,formY-top),drawObject(name),popGraphicsState())
    formY-=height+19
  }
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
