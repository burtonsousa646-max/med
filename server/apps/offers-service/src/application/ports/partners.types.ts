import type { OfferBundle } from '../offer-repository.ts'

/** Выбор из сохранённой кампании без адресов и персональных данных. */
export type Selection = Pick<OfferBundle['campaign'], 'organizationId' | 'salesPointIds'>

/** Публичная часть ответа справочника. */
export interface OrganizationView {
  organization: { organizationId: string; inn: string; name: string; website?: string }
  salesPoints: { salesPointId: string; name: string; address: string }[]
}

/** Оба метода ограничены абсолютным сроком входящего запроса в миллисекундах Unix. */
export interface PartnersDirectory {
  /** Возвращает все выбранные точки, включая отключённые, или отклоняет чтение целиком. */
  read(selection: Selection, deadline: number): Promise<OrganizationView>
  /** Проверяет одну пару независимо от выдачи уже опубликованного оффера. */
  check(
    organizationId: string,
    salesPointId: string,
    deadline: number,
  ): Promise<{ belongsToOrganization: boolean; isActive: boolean }>
}
