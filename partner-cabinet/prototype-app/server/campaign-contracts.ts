import { hasControlCharacters, jsonObject, requestObject } from './json-data.ts'
import { readFile } from 'node:fs/promises'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { db } from './db.ts'
import { draftKeyPattern } from './campaign-email.ts'
import { buildContractPdf, contractFileLimit, contractTemplate, requiredContractFields, type ContractAttachment, type ContractRecord } from '../shared/campaign-contract.ts'
import { parsePartnerDetails, partnerFieldError, type PartnerDetails } from '../shared/partner-details.ts'
import { readPartnerRegistry } from './partner-registry.ts'
import { readContractFile } from './contract-file.ts'
import { readContractOperator } from './contract-operator.ts'
import type { MvpSession } from '../shared/mvp-promo.ts'

const reusePermission=`exists (select 1 from campaign_contract_reuse_permissions p
  where p.contract_id=campaign_contracts.id and p.contract_version=campaign_contracts.version)`
const fields=`id,email,inn,company,details,created_at createdAt,signed_at signedAt,signed_by signedBy,sent_at sentAt,version,
  attachment_name attachmentName,submission_id submissionId,partner_is_rights_holder partnerIsRightsHolder,${reusePermission} reusable`
export function contractRecord(id:string,owner?:string):ContractRecord|null {
  const row=db.prepare(`select ${fields},
    (select name from campaign_contract_signed_copies where contract_id=campaign_contracts.id and version=campaign_contracts.version) signedCopyName,
    (select uploaded_at from campaign_contract_signed_copies where contract_id=campaign_contracts.id and version=campaign_contracts.version) signedCopyAt
    from campaign_contracts where id=?`+(owner?' and email=?':'')).get(id,...(owner?[owner]:[]))
  if (!row) return null
  const details = jsonObject(JSON.parse(String(row.details)))
  if (!details || !Object.values(details).every(field => typeof field === 'string')) throw new Error('В БД сохранены некорректные реквизиты договора.')
  return {...row,...(owner&&{signedBy:null}),details,partnerIsRightsHolder:row.partnerIsRightsHolder===1,reusable:row.reusable===1} as ContractRecord
}
export function contractForSubmission(id:string,owner?:string) {
  const row=db.prepare('select id,reused from campaign_submission_contracts where submission_id=?').get(id)
  const record=row?contractRecord(String(row.id),owner):null
  return record&&row?.reused===1?{...record,reused:true}:record
}

export function findReusableContract(email:string,inn:string,reference?:{id:string;version:number}) {
  const match=reference?'and id=? and version=?':'order by signed_at desc,created_at desc,id limit 1'
  return db.prepare(`select id,signed_at from campaign_contracts
    where email=? and inn=? and signed_at is not null and submission_id is not null and ${reusePermission} ${match}`)
    .get(email,inn,...(reference?[reference.id,reference.version]:[]))
}
function validAttachment(value: unknown): value is ContractAttachment {
  const file = jsonObject(value)
  if (!file || typeof file.name!=='string'||!file.name.trim()||file.name.length>200
    ||hasControlCharacters(file.name, false)||file.name.includes('/')||file.name.includes('\\')
    ||typeof file.base64!=='string'||file.base64.length>Math.ceil(contractFileLimit/3)*4||!/^[a-zA-Z0-9+/]+={0,2}$/.test(file.base64)) return false
  const bytes=Buffer.from(file.base64,'base64')
  return bytes.length<=contractFileLimit && (file.type==='application/pdf' && bytes.subarray(0,5).toString()==='%PDF-' ||
    file.type==='image/png' && bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a' || file.type==='image/jpeg' && bytes[0]===255 && bytes[1]===216)
}
export function contractDownload(id:string,owner?:string,inline=false,version?:string) {
  const row=db.prepare('select version,document from campaign_contracts where id=?'+(owner?' and email=?':'')).get(id,...(owner?[owner]:[]))
  if(!row?.document)return new Response(null,{status:404})
  if(version!==undefined && version!==String(row.version))return new Response('Версия договора изменилась. Обновите страницу.',{status:409})
  return new Response(new Uint8Array(row.document as Uint8Array),{headers:{
    'Content-Type':'application/pdf','Content-Disposition':`${inline ? 'inline' : 'attachment'}; filename="contract-${id}-v${String(row.version)}.pdf"`,
    'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':inline?"default-src 'none'; frame-ancestors 'self'":"sandbox; default-src 'none'"}})
}
export function signedContractDownload(id:string,version?:string) {
  const row=db.prepare(`select copy.document,copy.type,copy.version from campaign_contract_signed_copies copy
    join campaign_contracts contract on contract.id=copy.contract_id and contract.version=copy.version
    where contract.id=? and contract.submission_id is not null`).get(id)
  if(!row)return new Response(null,{status:404})
  if(version!==String(row.version))return new Response('Версия договора изменилась. Обновите страницу.',{status:409})
  const extension=row.type==='application/pdf'?'pdf':row.type==='image/png'?'png':'jpg'
  return new Response(new Uint8Array(row.document as Uint8Array),{headers:{
    'Content-Type':String(row.type),'Content-Disposition':`attachment; filename="signed-contract-v${String(row.version)}.${extension}"`,
    'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'"}})
}
export type ContractSender=(email:string,pdf:Uint8Array,id:string)=>Promise<void>
export function partnerContracts(send:ContractSender,submittedCampaign:(email:string,id:string)=>string|undefined) {
  const router=new Hono<{Variables:{session:MvpSession}}>()
  let reading=0
  router.post('/read-file',bodyLimit({maxSize:4_300_000,onError:c=>c.json({message:'Выберите файл до 3 МБ.'},413)}),async c=>{
    const file: unknown = await c.req.json().catch(() => null)
    if(!validAttachment(file))return c.json({message:'Выберите PDF, PNG или JPG до 3 МБ.'},422)
    if(reading>=3)return c.json({message:'Распознавание занято. Попробуйте ещё раз.'},429)
    reading++
    try { return c.json(await readContractFile(file,AbortSignal.any([c.req.raw.signal,AbortSignal.timeout(100_000)]))) }
    catch {return c.json({message:'Не удалось прочитать реквизиты. Введите их вручную.'},422)}
    finally {reading--}
  })
  router.get('/defaults',c=>{
    const profile=c.var.session.profile
    if(!profile)return c.json({})
    // Только данные этого партнёра и выбранного ИНН. Подпись и разрешение на повторную отправку не переносим.
    const last=db.prepare(`select details from campaign_contracts where email=? and inn=? and details<>'{}'
      order by created_at desc,rowid desc limit 1`).get(c.var.session.email,profile.inn)
    const data=readPartnerRegistry(profile.inn,Date.now())
    const okved=data?.okved && !partnerFieldError('okved',data.okved,profile.inn)?data.okved:undefined
    if(last) {
      const details = JSON.parse(String(last.details)) as PartnerDetails
      return c.json({...details,okved:details.okved||okved})
    }
    return c.json({legalName:data?.legalName||profile.company,legalAddress:data?.legalAddress||profile.addr,kpp:data?.kpp,
      ogrn:data?.ogrn,signer:data?.manager,signerRole:data?.managerRole,taxSystem:data?.taxSystem,okved})
  })
  router.get('/reusable',c=>{
    const {email,profile}=c.var.session
    const row=profile&&findReusableContract(email,profile.inn)
    return c.json(row?contractRecord(String(row.id),email):null)
  })
  router.get('/:id',c=>c.json(contractRecord(c.req.param('id'),c.var.session.email)))
  router.get('/:id/pdf',c=>contractDownload(c.req.param('id'),c.var.session.email,c.req.query('view')==='inline',c.req.query('version')))
  router.post('/:id',bodyLimit({maxSize:4_300_000,onError:c=>c.json({message:'Приложите файл до 3 МБ.'},413)}),async c=>{
    const id=c.req.param('id'),{email,profile}=c.var.session
    const body = await requestObject(c.req)
    if(!draftKeyPattern.test(id)||!profile||body?.inn!==profile.inn)return c.json({message:'Укажите компанию для договора.'},422)
    if(submittedCampaign(email,id))return c.json({message:'Кампания уже отправлена. Откройте её в кабинете.'},409)
    const draft=db.prepare("select email,inn,version,json_extract(data,'$.contractInput.confirmedInn') confirmedInn from partner_campaign_drafts where id=?").get(id)
    if(draft && (draft.email!==email || draft.inn && draft.inn!==profile.inn))return c.json({message:'Черновик недоступен.'},404)
    if(draft && draft.version!==body.draftVersion)return c.json({message:'Черновик изменился. Откройте сохранённую версию.'},409)
    const old=contractRecord(id)
    if(!old && draft && draft.confirmedInn!==profile.inn)return c.json({message:'Подтвердите ИНН компании в этом черновике.'},422)
    if(old && (old.email!==email||old.inn!==profile.inn))return c.json({message:'Договор недоступен.'},404)
    if(old?.signedAt || old?.submissionId || body.version!==(old?.version??0))return c.json({message:'Договор изменился. Обновите страницу.'},409)
    if(body.partnerIsRightsHolder!==undefined && typeof body.partnerIsRightsHolder!=='boolean')return c.json({message:'Проверьте сведения о правообладателе.'},422)
    const rawAttachment = body.attachment
    let details
    try {details=parsePartnerDetails(body.details,profile.inn)} catch {return c.json({message:'Проверьте формат реквизитов.'},422)}
    const attachment = validAttachment(rawAttachment) ? rawAttachment : undefined
    if(!details?.legalName || (rawAttachment && !attachment))return c.json({message:'Укажите наименование и проверьте файл реквизитов.'},422)
    if(requiredContractFields(profile.inn).some(k=>!details[k]))return c.json({message:'Дополните обязательные реквизиты для договора.'},422)
    const next:ContractRecord={id,email,inn:profile.inn,company:details.legalName,details,createdAt:Date.now(),signedAt:null,signedBy:null,
      version:(old?.version??0)+1,sentAt:null,submissionId:null,attachmentName:attachment?.name??null,
      partnerIsRightsHolder:body.partnerIsRightsHolder??old?.partnerIsRightsHolder??false}
    const {operator,status}=await readContractOperator()
    if(status.source==='invalid')return c.json({message:'Сейчас не удаётся сформировать договор. Попробуйте позже.'},503)
    const [template,font]=await Promise.all([readFile(new URL('../public/docs/'+contractTemplate+'.pdf',import.meta.url)),readFile(new URL('../../design-system/fonts/beelinesans-regular.ttf',import.meta.url))])
    let document
    try {document=await buildContractPdf(template,font,next,operator,attachment)} catch {return c.json({message:'Не удалось сформировать PDF. Проверьте реквизиты и приложение.'},422)}
    // Пока готовился PDF, партнёр мог отправить кампанию из другой вкладки по действующему договору.
    if(submittedCampaign(email,id))return c.json({message:'Кампания уже отправлена. Откройте её в кабинете.'},409)
    if(draft && !db.prepare('select 1 from partner_campaign_drafts where id=? and email=? and inn is ? and version=?').get(id,email,draft.inn,draft.version))
      return c.json({message:'Черновик изменился во время формирования договора. Повторите после проверки.'},409)
    const saved=db.prepare(`insert into campaign_contracts(id,email,inn,company,details,created_at,document,attachment_name,version,partner_is_rights_holder) values (?,?,?,?,?,?,?,?,?,?)
      on conflict(id) do update set company=excluded.company,details=excluded.details,created_at=excluded.created_at,document=excluded.document,
      attachment_name=excluded.attachment_name,version=excluded.version,partner_is_rights_holder=excluded.partner_is_rights_holder,sent_at=null
      where email=excluded.email and inn=excluded.inn and signed_at is null and submission_id is null and version=excluded.version-1`)
      .run(id,email,profile.inn,next.company,JSON.stringify(details),next.createdAt,document,next.attachmentName,next.version,Number(next.partnerIsRightsHolder))
    return saved.changes?c.json(next):c.json({message:'Договор изменился. Обновите страницу.'},409)
  })
  router.post('/:id/signed-copy',bodyLimit({maxSize:4_300_000,onError:c=>c.json({message:'Выберите файл до 3 МБ.'},413)}),async c=>{
    const id=c.req.param('id'),{email}=c.var.session
    const body = await requestObject(c.req)
    const record=contractRecord(id,email)
    if(!record)return c.json({message:'Договор недоступен.'},404)
    if(!record.submissionId)return c.json({message:'Сначала отправьте кампанию.'},409)
    if(record.signedAt!==null)return c.json({message:'Менеджер уже подтвердил подписанный договор.'},409)
    if(record.version!==body?.version)return c.json({message:'Версия договора изменилась. Обновите страницу.'},409)
    const file=body.file
    if(!validAttachment(file))return c.json({message:'Выберите PDF, PNG или JPG до 3 МБ.'},422)
    const saved=db.prepare(`insert into campaign_contract_signed_copies(contract_id,version,name,type,document,uploaded_at)
      select id,version,?,?,?,? from campaign_contracts where id=? and email=? and version=? and submission_id is not null and signed_at is null
      on conflict(contract_id) do update set version=excluded.version,name=excluded.name,type=excluded.type,document=excluded.document,
        uploaded_at=max(excluded.uploaded_at,campaign_contract_signed_copies.uploaded_at+1)`)
      .run(file.name,file.type,Buffer.from(file.base64,'base64'),Date.now(),id,email,record.version)
    return saved.changes?c.json(contractRecord(id,email)):c.json({message:'Договор изменился. Обновите страницу.'},409)
  })
  router.post('/:id/email',c=>emailContract(c,c.req.param('id'),send,c.var.session.email))
  return router
}

export async function emailContract(c:Context,id:string,send:ContractSender,owner?:string) {
    const record=contractRecord(id,owner)
    if(!record)return c.json({message:'Сначала сформируйте договор.'},404)
    const body = await requestObject(c.req)
    if(body?.version!==undefined && body.version!==record.version)return c.json({message:'Версия договора изменилась. Обновите страницу.'},409)
    const now=Date.now()
    const claim=db.prepare('update campaign_contracts set mailing_at=? where id=? and version=? and coalesce(mailing_at,0)<? and coalesce(sent_at,0)<? returning document')
      .get(now,id,record.version,now-120_000,now-60_000)
    if(!claim)return c.json({message:'Письмо уже отправляется или недавно было отправлено.'},429)
    try {await send(record.email,claim.document as Uint8Array,id)}
    catch {
      db.prepare('update campaign_contracts set mailing_at=null where id=? and mailing_at=?').run(id,now)
      return c.json({message:'Не удалось отправить письмо. Можно повторить отправку или скачать PDF.'},503)
    }
    db.prepare('update campaign_contracts set mailing_at=null,sent_at=case when version=? then ? else sent_at end where id=? and mailing_at=?').run(record.version,now,id,now)
    return c.json({sent:true})
}
