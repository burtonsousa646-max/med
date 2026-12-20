/** Данные сессии от Gateway, сами по себе не предоставляют доступ. */
export interface Principal {
  userId: string
  companyId: string
}

/** Идентичность сессии и цель операции над одной кампанией. */
export interface Target {
  actor: Principal | undefined
  id: string | undefined
}

/** Ревизия и ключ обязательны даже для старых клиентов DeleteDraft. */
export interface Mutation extends Target {
  key: string | undefined
  revision: number | undefined
}
