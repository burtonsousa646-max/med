import { hasControlCharacters, isRecord } from './json-data.ts'
import { type PartnerDetails, partnerFields } from './partner-details.ts'
import { maxOfferTermsLength, validPromoTerms, validPromoCompany, validPromoImages, invalidAudienceFields, type Promo } from './mvp-promo.ts'
import { maxCreativeDescription } from './offer-image.ts'
import { validOfferLocationPoints } from './offer-location.ts'

export const setupSteps = ['Предложение', 'Предложение', 'Оформление'] as const
export const contractMailbox = 'beepartners@beeline.ru'
export const placementPromo = {
  price: '1 000 ₽',
  endDate: '2027-03-01',
  endLabel: '1 марта 2027 года',
  lastDayLabel: '28 февраля 2027 года',
} as const
export const promotionEndsAt = Date.parse(placementPromo.endDate + 'T00:00:00+03:00')
export const placementTerms = `Размещение — ${placementPromo.price} до ${placementPromo.endLabel}.`
export type ContractInput = {
  method?:'inn'|'file'|'manual'
  editing?:boolean
  inn?:string
  lookupInn?:string
  confirmedInn?:string
  rightsHolder?:{inn:string;partnerIsRightsHolder:boolean}
  companyName?:string
  manual?:{inn:string;fields:PartnerDetails}
  fields?:PartnerDetails
  beforeEdit?:{fields?:PartnerDetails;partnerIsRightsHolder?:boolean}
  fileSource?:{name:string;inn:string;enteredInn?:string}
  fileFields?:PartnerDetails
  attachment?:import('./campaign-contract.ts').ContractAttachment
}
export const importFields=['brandName','activity','cond','off','code','till','terms'] as const
type ImportValues=Partial<Pick<Promo,typeof importFields[number]>>
type ManualField=typeof importFields[number]|'logo'
export type ImportedSource={website:string; values:ImportValues; manual?:ManualField[]}

export function markManual(source:ImportedSource|undefined,key:keyof Promo) {
  if(key!=='logo' && !importFields.some(field=>field===key))return source
  const manual=new Set(source?.manual)
  manual.add(key as ManualField)
  return {...source,website:source?.website??'',values:source?.values??{},manual:[...manual]}
}
export const maxOfferSourceLength = maxOfferTermsLength
export type PartnerDraft = {orderSite?:string; sourceText?:string; contractInput?:ContractInput; imported?:ImportedSource; creativeSource?:string; promo:Promo; step:number; adReviewed:boolean; audienceReviewed:boolean; sourceReady:boolean}
export type SavedPartnerDraft = {data:PartnerDraft; version:number; updatedAt:number}
export type DraftSummary = {id:string; code:string; title:string; step:number; updatedAt:number}

// Черновик хранит и ошибочный ввод. Подтверждение и формирование договора проверяют реквизиты строго.
const draftInn=(value:unknown)=>typeof value==='string' && value.length<=64 && !hasControlCharacters(value)
const draftFields=(value:unknown)=>!!value && typeof value==='object' && !Array.isArray(value) &&
  Object.entries(value).every(([key,v])=>Object.hasOwn(partnerFields,key) && typeof v==='string' && v.length<=2000)

export function validPartnerDraft(data:unknown):data is PartnerDraft {
  if(!isRecord(data))return false
  if (typeof data.step!=='number' || ![1,2,3].includes(data.step) ||
      [data.adReviewed,data.audienceReviewed,data.sourceReady].some(flag=>typeof flag!=='boolean')) return false
  if (data.orderSite !== undefined && (typeof data.orderSite !== 'string' || data.orderSite.length>250)) return false
  if (data.sourceText !== undefined && (typeof data.sourceText !== 'string' || data.sourceText.length > maxOfferSourceLength)) return false
  const contract=data.contractInput
  if(data.creativeSource!==undefined && (typeof data.creativeSource!=='string' || data.creativeSource.length>maxCreativeDescription))return false
  if(data.imported!==undefined && !isRecord(data.imported))return false
  const manual=data.imported?.manual
  if(manual!==undefined && (!Array.isArray(manual)||manual.length>importFields.length+1||new Set(manual).size!==manual.length||
    manual.some((key:unknown)=>key!=='logo'&&!importFields.some(field=>field===key))))return false
  if(data.imported && (typeof data.imported.website!=='string' || data.imported.website.length>250 ||
      !isRecord(data.imported.values) ||
      !Object.entries(data.imported.values).every(([k,v])=>importFields.some(field=>field===k)&&typeof v==='string'&&v.length<=(k==='terms'?maxOfferTermsLength:100)))) return false
  if (contract!==undefined) {
    if(!isRecord(contract) || (contract.method!==undefined && !['inn','file','manual'].some(method=>method===contract.method)))return false
    if(contract.fileSource!==undefined && !isRecord(contract.fileSource))return false
    if(contract.manual!==undefined && !isRecord(contract.manual))return false
    if(contract.editing!==undefined && typeof contract.editing!=='boolean')return false
    if([contract.inn,contract.lookupInn,contract.fileSource?.enteredInn].some(v=>v!==undefined && !draftInn(v)))return false
    if(contract.beforeEdit!==undefined && (!isRecord(contract.beforeEdit) || (contract.beforeEdit.partnerIsRightsHolder!==undefined && typeof contract.beforeEdit.partnerIsRightsHolder!=='boolean')))return false
    if(contract.confirmedInn!==undefined && (typeof contract.confirmedInn!=='string' || contract.confirmedInn!==contract.inn || !/^(?:\d{10}|\d{12})$/.test(contract.confirmedInn)))return false
    const rightsHolder=contract.rightsHolder
    if(rightsHolder!==undefined && (!isRecord(rightsHolder) || typeof rightsHolder.inn!=='string' || !/^(?:\d{10}|\d{12})$/.test(rightsHolder.inn)
      || (rightsHolder.inn!==contract.inn && rightsHolder.inn!==contract.manual?.inn) || typeof rightsHolder.partnerIsRightsHolder!=='boolean'))return false
    if(contract.companyName!==undefined && (typeof contract.companyName!=='string' || contract.companyName.length>80))return false
    if(contract.manual!==undefined){
      const m=contract.manual
      if(!draftInn(m.inn) || !draftFields(m.fields))return false
    }
    for(const fields of [contract.fields,contract.fileFields,contract.beforeEdit?.fields])if(fields!==undefined && !draftFields(fields))return false
    const source=contract.fileSource
    if(source!==undefined && (typeof source.name!=='string' || !source.name.trim() || source.name.length>200 ||
      typeof source.inn!=='string' || !/^(?:\d{10}|\d{12})?$/.test(source.inn)))return false
    if(contract.method==='file' && contract.confirmedInn && source?.inn && source.inn!==contract.confirmedInn)return false
    const f=contract.attachment
    if(f!==undefined && (!isRecord(f) || typeof f.name!=='string' || f.name.length>200 || !['application/pdf','image/png','image/jpeg'].some(type=>type===f.type) || typeof f.base64!=='string' || f.base64.length>4194304))return false
  }
  return validDraftPromo(data.promo)
}

export function validDraftPromo(p: unknown): p is Promo {
  return isRecord(p) && ['code','off','cond','site','till'].every(k=>typeof p[k]==='string')
    && validPromoTerms(p.terms) && validPromoTerms(p.redeemAt)
    && validPromoCompany(p)
    && validPromoImages(p)
    && (p.addresses === undefined || Array.isArray(p.addresses) && p.addresses.length<=10 && p.addresses.every((a:unknown)=>typeof a==='string' && a.length<=200))
    && (p.online === undefined || typeof p.online === 'boolean')
    && validOfferLocationPoints(p.addresses,p.locationPoints,p.online)
    && !invalidAudienceFields(p).length
}

export function mergeSource(promo:Promo, fields:ImportValues, website:string, previous?:ImportedSource) {
  const patch:ImportValues={}
  const imported:ImportValues={}
  const manual=new Set(previous?.manual)
  for(const key of importFields){
    if(manual.has(key))continue
    const wasImported=previous?.values[key]!==undefined && previous.values[key]===promo[key]
    if(!wasImported && (promo[key] || previous?.values[key]!==undefined)){
      manual.add(key)
      continue
    }
    if(wasImported && previous.website===website && !fields[key]){
      imported[key]=promo[key]
      continue
    }
    if(fields[key] || wasImported)patch[key]=fields[key] || ''
    if(fields[key])imported[key]=fields[key]
  }
  return {patch,imported:{website,values:imported,...(manual.size?{manual:[...manual]}:{})}}
}

export function offerFromTerms(promo:Promo) {
  const terms=promo.cond.trim()
  const discount=/^(?:[1-9]|[1-8]\d|90)$/.test(promo.off) ? 'Скидка '+promo.off+'%' : ''
  if(terms){
    const line=discount && /^(на|при|для|по|от)\s/i.test(terms) && !terms.includes('%')
      ? discount+' '+terms[0].toLowerCase()+terms.slice(1) : terms
    return line.length<=60 ? line : terms
  }
  if(discount)return discount+' по промокоду'
  const brand=promo.brandName?.trim()
  if(brand){
    const label='Предложение от '+brand
    if(label.length<=60)return label
  }
  return ''
}
