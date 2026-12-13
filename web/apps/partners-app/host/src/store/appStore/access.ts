import type { AppAccess, SectionMetadata } from '../../model/sections.types'

export interface AccessState {
  access: AppAccess | null
  sidebarMenu: readonly SectionMetadata[] | null
}
