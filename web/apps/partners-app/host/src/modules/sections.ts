import type { AppFlags } from '../api/feature-flags'
import type { PartnerAccessResponse } from '../api/user-access'
import type { RemoteLoader } from '../components/RemoteBoundary/RemoteBoundary.types'
import { SECTION_FLAGS } from '../model/feature-flags'

// Флаги сотрудников опубликованы до подключения маршрутов в T13.
export type SectionId = Exclude<keyof typeof SECTION_FLAGS, `staff-${string}`>

export interface SectionMetadata {
  id: SectionId
  title: string
  href: `/app/${SectionId}`
  flag: (typeof SECTION_FLAGS)[SectionId]
}

export interface AppSection extends SectionMetadata {
  permission?: string
  load?: RemoteLoader
}

export interface AppAccess {
  owner: string
  role: PartnerAccessResponse['role']
  permissions: readonly string[]
  flags: AppFlags
  deniedSections: readonly string[]
}

/** Реестр маршрутов и загрузчиков разделов кабинета. */
export const sections: readonly AppSection[] = [
  { id: 'dashboard', title: 'Главная', href: '/app/dashboard', flag: SECTION_FLAGS.dashboard },
  {
    id: 'my-campaigns',
    title: 'Мои кампании',
    href: '/app/my-campaigns',
    flag: SECTION_FLAGS['my-campaigns'],
  },
  { id: 'stats', title: 'Статистика', href: '/app/stats', flag: SECTION_FLAGS.stats },
  {
    id: 'organization',
    title: 'Организация',
    href: '/app/organization',
    flag: SECTION_FLAGS.organization,
  },
]

/** Находит зарегистрированный раздел по адресу. */
export function findSection(path: string) {
  return sections.find(({ href }) => href === path.replace(/\/$/, ''))
}

/** Возвращает раздел с загрузчиком только при подтверждённом доступе. */
export function getAllowedSection(section: AppSection, access: AppAccess | null) {
  if (
    !access ||
    access.flags[section.flag] !== true ||
    access.deniedSections.includes(section.id) ||
    !section.permission ||
    !section.load ||
    !access.permissions.includes(section.permission)
  ) {
    return undefined
  }

  return { ...section, permission: section.permission, load: section.load }
}
