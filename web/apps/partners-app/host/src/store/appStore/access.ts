import type { AppAccess, SectionMetadata } from '../../modules/sections'

export interface AccessState {
  access: AppAccess | null
  sidebarMenu: readonly SectionMetadata[] | null
}
