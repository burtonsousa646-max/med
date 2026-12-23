export type { PartnersDirectory, OrganizationView, Selection } from './partners.types.ts'

export const PARTNERS_DIRECTORY = Symbol('PartnersDirectory')

/** Сбой обязательного обогащения прерывает выдачу целиком, включая страницу. */
export class DirectoryUnavailable extends Error {
  /** Скрывает причину отказа и сведения о чужой организации от внешнего канала. */
  constructor() {
    super('Сведения об организации временно недоступны')
  }
}
