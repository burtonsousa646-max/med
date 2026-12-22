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
export const contractTemplate='oferta_0.1-partner'
export const contractFileLimit=3*1024*1024
export function requiredContractFields(inn:string):(keyof PartnerDetails)[] {
  return partnerFieldKeys.filter(k=>k!=='signerAuthority' && k!=='contactPhone' && !(inn.length===12 && (k==='kpp'||k==='signerRole')))
}

export async function buildContractPdf(template:Uint8Array,fontBytes:Uint8Array,record:ContractRecord,operator:ContractOperator,attachment?:ContractAttachment) {
  const [{PDFDocument,PageSizes,rgb,PDFDict,PDFName,PDFNumber,drawObject,pushGraphicsState,popGraphicsState,translate,scale},fontkit]=await Promise.all([import('pdf-lib'),import('@pdf-lib/fontkit')])
  const doc=await PDFDocument.load(template,{updateMetadata:false})
  doc.registerFontkit(fontkit.default)
  const font=await doc.embedFont(fontBytes,{subset:true})
  const date=new Date(record.createdAt)
  doc.setCreationDate(date)
  doc.setModificationDate(date)
  doc.setTitle('Договор № '+record.id+' · версия '+String(record.version))

  // In oferta_0.1 the last page of the main terms ends section 11 with the platform website.
  // The remaining three template pages form a separate, conditional trademark letter.
  const termsEnd=doc.getPage(14)
  const instructions=doc.getPage(15), trademarkForm=doc.getPage(16), trademarkContinuation=doc.getPage(17)
  const rows:[string,string][]=[['ИНН',record.inn],['Почта',record.email]]
  for(const key of partnerFieldKeys){
    const value=key==='legalName' ? record.details.legalName||record.company : record.details[key]
    if(value)rows.push([partnerFields[key].label,value])
  }

  const ink=rgb(.15,.18,.23)

  // В разделе 11 шаблона отведены две строки над номером страницы.
  const paymentRows=[
    'Платёжные реквизиты: '+operator.bank+', БИК '+operator.bik+'.',
    'Расчётный счёт '+operator.account+', корреспондентский счёт '+operator.correspondentAccount+'.',
  ]
  const operatorPage=doc.getPage(13)
  paymentRows.forEach((text,index)=>{
    const size=Math.min(11,479/font.widthOfTextAtSize(text,1))
    operatorPage.drawText(text,{x:65.28,y:78-index*15,font,size})
  })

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
    if(y-height>=54)return
    page=doc.insertPage(insertAt++,PageSizes.A4)
    const header='Договор № '+record.id+', версия '+String(record.version)+'. ИНН партнёра '+record.inn
    page.drawText(header,{x:50,y:785,font,size:10,color:ink})
    y=755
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
  paragraph('Версия документа: '+String(record.version)+'. Дата формирования: '+date.toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'}),10,12)
  paragraph('Реквизиты и подпись партнёра',15,9)
  for(const [label,value] of rows)paragraph(label+': '+value)
  if(attachment)paragraph('Приложены реквизиты: '+attachment.name)
  // При длинных реквизитах переносим обе подписи вместе.
  const signatures:[string,number,number][]=[
    ['Подпись партнёра ____________________     Дата ______________',11,18],
    ['Оператор — ПАО «ВымпелКом»',15,9],
    [operator.signerRole,11,5],
    [operator.signer,11,12],
    ['Подпись оператора ____________________     Дата ______________',11,12],
    ['Далее приведены условия оферты. Письмо по зарегистрированному товарному знаку в приложении № 1 оформляется отдельно при необходимости.',10,5],
  ]
  ensureSpace(signatures.reduce((height,[text,size,after])=>
    height+wrapped(text,size,page.getWidth()-100).length*(size+3)+after,12))
  y-=12
  for(const [text,size,after] of signatures)paragraph(text,size,after)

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

  // Ownership is confirmed separately for this contract; never infer it from an INN.
  const ownsMark=record.partnerIsRightsHolder===true
  const blank='________________'
  const signer=[record.details.signerRole,record.details.signer].filter(Boolean).join(', ')||blank
  const authority=record.details.signerAuthority||blank
  const registration=record.inn.length===12?'ОГРНИП':'ОГРН'
  const party=record.details.legalName||record.company
  const partyIds=party+', '+registration+' '+(record.details.ogrn??'[___]')+', ИНН '+record.inn
  const partyCard=partyIds+', '+(record.details.legalAddress??'[___]')
  const choice=ownsMark?'Партнер является Правообладателем.':
    'Выбрать применимый вариант: Партнер является Правообладателем / Партнер использует знак на основании [договор, дата, номер, объем прав и разрешений].'
  const clause='2. Партнер по Оферте: '+partyCard+'. Идентификатор ЛК (при наличии): [___]. '+
    'Заказ / оффер: [___]. '+choice+' Подтверждающие документы прилагаются.'
  const clauseSize=[11,10,9].find(size=>wrapped(clause,size,479).length*(size+3)<=351)??9
  let formY=688
  for(const text of wrapped(clause,clauseSize,479)){
    trademarkForm.drawText(text,{x:65.3,y:formY,font,size:clauseSize,color:ink})
    formY-=clauseSize+3
  }
  let formPage=trademarkForm
  formY-=5
  function resources(page:import('pdf-lib').PDFPage) {
    const dictionary=page.node.Resources()
    if(!dictionary)throw new Error('В шаблоне договора нет ресурсов страницы')
    return dictionary
  }
  const blocks=resources(trademarkForm).lookup(PDFName.of('XObject'),PDFDict)
  function templateBlock(name:string){
    const key=PDFName.of(name)
    const block=blocks.lookup(key) as import('pdf-lib').PDFStream
    const top=block.dict.lookup(PDFName.of('FirstBaseline'),PDFNumber).asNumber()
    const bottom=block.dict.lookup(PDFName.of('LastBaseline'),PDFNumber).asNumber()
    return {key,top,height:top-bottom}
  }
  const subjectClause='1.1. До начала размещения зарегистрированного товарного знака Партнер направляет письмо и приложения на beepartners@beeline.ru. '+
    'Тема сообщения: «Товарный знак — '+party+' — ИНН '+record.inn+' — [номер регистрации знака]». '+
    'В сообщении указываются идентификатор ЛК (при наличии), номер Заказа или оффера, присвоенный в ЛК либо в переписке, имя и контакты ответственного представителя.'
  const subjectSize=wrapped(subjectClause,11,479).length<=7?11:9
  let instructionsY=664
  for(const text of wrapped(subjectClause,subjectSize,479)){
    instructions.drawText(text,{x:65.3,y:instructionsY,font,size:subjectSize,color:ink})
    instructionsY-=subjectSize+3
  }
  instructionsY-=5
  function placeBlock(sheet:typeof page,block:ReturnType<typeof templateBlock>,at:number,factor=1){
    sheet.pushOperators(pushGraphicsState(),translate(65.3,at),scale(factor,factor),
      translate(-65.3,-block.top),drawObject(block.key),popGraphicsState())
  }
  if(ownsMark){
    const rules=templateBlock('PreparationRules')
    placeBlock(instructions,rules,instructionsY)
    instructionsY-=rules.height+24
    const addressee=templateBlock('LetterAddressee')
    const heading=templateBlock('LetterHeading')
    const sender='От: '+partyCard
    const opening='Настоящим '+party+', в лице представителя ('+signer+'), действующего на основании: '+authority+
      ', далее — Правообладатель, подтверждает следующее.'
    const letterHeight=(size:number)=>addressee.height+heading.height+4*18+
      (wrapped(sender,size,479).length+wrapped(opening,size,479).length)*(size+3)
    const fit=[11,10,9].find(size=>instructionsY-letterHeight(size)>=54)
    const size=fit??11
    let letterPage=instructions
    if(!fit){
      letterPage=doc.insertPage(doc.getPages().indexOf(trademarkForm),PageSizes.A4)
      resources(letterPage).set(PDFName.of('XObject'),blocks)
      instructionsY=780
    }
    function letterBlock(block:typeof addressee){
      placeBlock(letterPage,block,instructionsY)
      instructionsY-=block.height+18
    }
    function letterParagraph(value:string){
      for(const text of wrapped(value,size,479)){
        if(instructionsY<54){
          letterPage=doc.insertPage(doc.getPages().indexOf(trademarkForm),PageSizes.A4)
          resources(letterPage).set(PDFName.of('XObject'),blocks)
          instructionsY=780
        }
        letterPage.drawText(text,{x:65.3,y:instructionsY,font,size,color:ink})
        instructionsY-=size+3
      }
      instructionsY-=5
    }
    letterBlock(addressee)
    letterParagraph(sender)
    letterBlock(heading)
    letterParagraph(opening)
  }else{
    const remainder=templateBlock('InstructionsAfterSubject')
    placeBlock(instructions,remainder,instructionsY,Math.min(1,(instructionsY-57)/remainder.height))
  }
  function reserveFormSpace(height:number){
    if(formY-height>=54)return
    if(formPage===trademarkForm)formPage=trademarkContinuation
    else {
      formPage=doc.insertPage(doc.getPages().indexOf(formPage)+1,PageSizes.A4)
      resources(formPage).set(PDFName.of('XObject'),blocks)
    }
    formY=780
  }
  function drawBlock(block:ReturnType<typeof templateBlock>){
    placeBlock(formPage,block,formY)
    formY-=block.height+19
  }
  function formParagraph(value:string,size:number){
    for(const text of wrapped(value,size,479)){
      formPage.drawText(text,{x:65.3,y:formY,font,size,color:ink})
      formY-=size+3
    }
    formY-=5
  }
  for(const name of blocks.keys().map(key=>key.decodeText()).filter(key=>key.startsWith('OfferBlock')).sort()){
    if(ownsMark && name==='OfferBlock09HolderSignature')continue // The unfilled rightsholder signature is replaced below.
    if(ownsMark && name==='OfferBlock06HolderContact'){
      const contact='8. О прекращении, ограничении или оспаривании прав, отзыве или изменении разрешений '+
        'Правообладатель сообщает Оператору на beepartners@beeline.ru и Партнеру незамедлительно, но не позднее одного рабочего дня после того, как ему стало об этом известно. '+
        'Контакт Правообладателя для проверки письма: ФИО и должность: '+blank+
        '; электронная почта: '+record.email+'; телефон: '+(record.details.contactPhone||blank)+'.'
      reserveFormSpace(wrapped(contact,11,479).length*14)
      formParagraph(contact,11)
      continue
    }
    const block=templateBlock(name)
    reserveFormSpace(block.height)
    drawBlock(block)
  }
  const confirmation=ownsMark?undefined:templateBlock('PartnerConfirmation')
  const signature=templateBlock('PartnerSignature')
  const signatureRows=[
    (ownsMark?'Правообладатель: '+party:'Партнер: '+partyIds)+'.',
    'Подписант: '+signer+'; основание полномочий: '+authority+'.',
  ]
  const noSecondSignature='Повторное подтверждение Партнера не требуется в соответствии с пунктом 1.2 приложения.'
  const confirmationHeight=(size:number)=>(confirmation?confirmation.height+19:0)+signature.height+
    signatureRows.reduce((height,text)=>height+wrapped(text,size,479).length*(size+3)+5,0)+
    (ownsMark?19+wrapped(noSecondSignature,10,479).length*13:0)
  const size=[11,10,9].find(size=>formY-confirmationHeight(size)>=54)??11
  reserveFormSpace(confirmationHeight(size))
  if(confirmation)drawBlock(confirmation)
  for(const value of signatureRows)formParagraph(value,size)
  drawBlock(signature)
  if(ownsMark)formParagraph(noSecondSignature,10)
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
