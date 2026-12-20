/** Идентификатор операции и отпечаток нормализованных параметров без сохранения тела. */
export interface CommandIdentity {
  actorId: string
  operation: string
  key: string
  campaignId: string
  requestHash: string
}
