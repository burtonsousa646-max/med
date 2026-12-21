/** Раздел определяет область выборки и необходимое полномочие. */
export type PointList = 'org' | 'campaign'

/** Снимок результата в справочнике, включая версию для следующей правки. */
export interface DirectoryPoint {
  salesPointId: string
  name: string
  address: string
  isActive: boolean
  revision: number
}

/** Обязательные поля создания и полной замены точки. */
export interface PointInput {
  actorUserId: string
  idempotencyKey: string
  name: string
  address: string
}

/** Данные команды после нормализации. Новый UUID не участвует в сравнении повторов. */
export type PointCommand = PointInput & { requestHash: string; salesPointId: string } & (
    { operation: 'create' } | { operation: 'update'; expectedRevision: number; isActive: boolean }
  )

/** Чтение после проверки текущего членства и атомарная запись с квитанцией. */
export interface PointDirectoryRepository {
  list(
    actorUserId: string,
    mode: PointList,
    after: (organizationId: string) => string | undefined,
    take: number,
  ): Promise<{ organizationId: string; points: DirectoryPoint[] }>
  save(command: PointCommand): Promise<DirectoryPoint>
}
