import type { components, operations } from '../src/api.gen.ts'

export type Review = components['schemas']['SubmissionReview']
export type MarketOffer = components['schemas']['MarketOffer']
export type MarketNearbyItem = components['schemas']['MarketNearbyItem']
export type MarketNearbyResponse = operations['listMarketNearbyOffers']['responses'][200]['content']['application/json']
export type MarketCardCopy = components['schemas']['MarketCardCopy']
export const reviewLabels = {review:'На проверке', awaiting_payment:'Ожидает оплаты', published:'На витрине', expired:'Срок предложения истёк'}

export const marketOfferPath = (id:string) => '/market/offer/'+encodeURIComponent(id)
export const partnerPreviewHash = '#partner-preview'
export const partnerPreviewPath = (id:string) => marketOfferPath(id)+partnerPreviewHash
export const staffPreviewHash = '#staff-preview'
export const staffPreviewPath = (publicId:string) => marketOfferPath(publicId)+staffPreviewHash
