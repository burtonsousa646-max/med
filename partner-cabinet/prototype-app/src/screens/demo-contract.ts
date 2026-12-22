import { contractFileLimit,requiredContractFields,type ContractAttachment,type ContractRecord } from '../../shared/campaign-contract'
import { parsePartnerDetails } from '../../shared/partner-details'
import type { Profile } from '../../shared/mvp-promo'
import fontUrl from '../../../design-system/fonts/beelinesans-regular.ttf?url'

const prefix='beepartners-partner-demo-v1/contract/'
function parseAttachment(value: unknown): ContractAttachment | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'object' ||
    !('name' in value) || typeof value.name !== 'string' ||
    !('base64' in value) || typeof value.base64 !== 'string' ||
    !('type' in value) || (value.type !== 'application/pdf' && value.type !== 'image/png' && value.type !== 'image/jpeg')) {
    throw new Error('Проверьте реквизиты в приложенном файле.')
  }
  return { name: value.name, type: value.type, base64: value.base64 }
}

export function demoContract(id: string): ContractRecord | null {
  const record: unknown = JSON.parse(localStorage.getItem(prefix + id) ?? 'null')
  if (!record || typeof record !== 'object' ||
    !('inn' in record) || typeof record.inn !== 'string' ||
    !('email' in record) || typeof record.email !== 'string' ||
    !('company' in record) || typeof record.company !== 'string' ||
    !('details' in record) ||
    !('createdAt' in record) || typeof record.createdAt !== 'number' ||
    !('version' in record) || typeof record.version !== 'number') return null

  return {
    id, inn: record.inn, email: record.email, company: record.company,
    details: parsePartnerDetails(record.details, record.inn) ?? {},
    createdAt: record.createdAt, version: record.version,
    signedAt: 'signedAt' in record && typeof record.signedAt === 'number' ? record.signedAt : null,
    signedBy: 'signedBy' in record && typeof record.signedBy === 'string' ? record.signedBy : null,
    sentAt: 'sentAt' in record && typeof record.sentAt === 'number' ? record.sentAt : null,
    attachmentName: 'attachmentName' in record && typeof record.attachmentName === 'string' ? record.attachmentName : null,
    submissionId: 'submissionId' in record && typeof record.submissionId === 'string' ? record.submissionId : null,
    partnerIsRightsHolder: 'partnerIsRightsHolder' in record && record.partnerIsRightsHolder === true,
    ...('signedCopyName' in record && (typeof record.signedCopyName === 'string' || record.signedCopyName === null) &&
      { signedCopyName: record.signedCopyName }),
    ...('signedCopyAt' in record && (typeof record.signedCopyAt === 'number' || record.signedCopyAt === null) &&
      { signedCopyAt: record.signedCopyAt }),
    ...('reusable' in record && typeof record.reusable === 'boolean' && { reusable: record.reusable }),
    ...('reused' in record && typeof record.reused === 'boolean' && { reused: record.reused }),
  }
}
export function storeDemoContract(record:ContractRecord){localStorage.setItem(prefix+record.id,JSON.stringify(record))}
export function demoContracts() {
  return Object.keys(localStorage).filter(key => key.startsWith(prefix) && !key.endsWith('-annex-data'))
    .map(key => demoContract(key.slice(prefix.length))).filter(record => record !== null)
}
export function prepareDemoContract(id:string,email:string,profile:Profile,input:Record<string,unknown>) {
  const old=demoContract(id),details=parsePartnerDetails(input.details,profile.inn)
  if(!details?.legalName||input.inn!==profile.inn||old?.signedAt||old?.submissionId||(old?.version??0)!==input.version)throw new Error('Проверьте реквизиты и версию договора.')
  const partnerIsRightsHolder=input.partnerIsRightsHolder
  if(partnerIsRightsHolder!==undefined && typeof partnerIsRightsHolder!=='boolean')throw new Error('Проверьте сведения о правообладателе.')
  if(requiredContractFields(profile.inn).some(k=>!details[k]))throw new Error('Дополните обязательные реквизиты для договора.')
  const attachment = parseAttachment(input.attachment)
  if(attachment&&attachment.base64.length>Math.ceil(contractFileLimit/3)*4)throw new Error('Приложите файл до 3 МБ.')
  const record:ContractRecord={id,email,company:details.legalName,inn:profile.inn,createdAt:Date.now(),details,attachmentName:attachment?.name??null,
    version:(old?.version??0)+1,sentAt:null,signedAt:null,signedBy:null,submissionId:null,
    partnerIsRightsHolder:partnerIsRightsHolder??old?.partnerIsRightsHolder??false}
  if(attachment)localStorage.setItem(prefix+id+'-annex-data',JSON.stringify(attachment))
  else localStorage.removeItem(prefix+id+'-annex-data')
  storeDemoContract(record);return record
}
export async function demoContractUrl(record:ContractRecord) {
  const {buildContractPdf,contractTemplate,demoContractOperator}=await import('../../shared/campaign-contract')
  const [template,font]=await Promise.all([import.meta.env.BASE_URL+'docs/'+contractTemplate+'.pdf',fontUrl].map(async url=>new Uint8Array(await (await fetch(url)).arrayBuffer())))
  const value: unknown = JSON.parse(localStorage.getItem(prefix+record.id+'-annex-data')??'null')
  const attachment = parseAttachment(value)
  const pdf=await buildContractPdf(template,font,record,demoContractOperator,attachment)
  return URL.createObjectURL(new Blob([new Uint8Array(pdf)],{type:'application/pdf'}))
}
export async function downloadDemoContract(record:ContractRecord) {
  const link=document.createElement('a'),url=await demoContractUrl(record)
  link.href=url;link.download='Договор-'+record.id+'.pdf';link.click();setTimeout(()=> { URL.revokeObjectURL(url); },1000)
}
