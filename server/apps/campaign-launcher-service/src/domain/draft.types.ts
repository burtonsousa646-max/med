/** Поля, которые при создании может заполнить только Partners. */
export type LockedField = 'inn' | 'phone' | 'email' | 'customerName'

/** Снимок одного места приёма клиентов, допускает незавершённый ввод. */
export interface LocationInput {
  name: string
  address: string
  salesPointId?: string | undefined
}

/** Полное содержимое шага данных бизнеса. */
export interface Business {
  inn: string
  phone: string
  email?: string | undefined
  offerAccepted?: boolean | undefined
  customerName?: string | undefined
  industry?: string | undefined
  city?: string | undefined
  website?: string | undefined
  kpp?: string | undefined
  ogrn?: string | undefined
  okved?: string | undefined
  registryAddress?: string | undefined
  businessName?: string | undefined
  locations: LocationInput[]
}

/** Предложение до проверки полноты при отправке. */
export interface OfferInput {
  title?: string | undefined
  terms?: string | undefined
  promoCode?: string | undefined
  discountPercent?: number | undefined
  activationUrl?: string | undefined
  channel?: string | undefined
  startsOn?: string | undefined
  endsOn?: string | undefined
  regionIds: string[]
}

/** Заменяемая часть черновика. */
export interface Content {
  business: Business
  proposal: OfferInput
}

/** Текущая версия кампании в кабинете партнёра. */
export interface DraftView extends Content {
  id: string
  authorId: string
  organizationId?: string
  lockedFields: LockedField[]
  status: string
  revision: number
  contentRevision: number
  rejectedRevision?: number
  rejectionReason?: string
  offerId?: string
}

/** Действующий доступ инициатора и данные для первого заполнения. */
export interface Actor {
  userId: string
  organizationId?: string
  manager: boolean
  permissions: string[]
  profile: Partial<Record<LockedField, string>>
}

/** Переходы внутреннего согласования без запуска публикации. */
export type DecisionAction = 'submit' | 'approve' | 'reject'
export interface Decision {
  action: DecisionAction
  status: 'pending' | 'approved' | 'changes_required'
  reason?: string
}
