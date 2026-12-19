import { getAllowedSection, sections } from '../../modules/sections'
import { appStore } from './app-store'

/** Отмечает раздел недоступным и обновляет разрешённое меню. */
export function denySection(section: string) {
  const { access } = appStore.get()
  if (!access || access.deniedSections.includes(section)) return

  const nextAccess = { ...access, deniedSections: [...access.deniedSections, section] }
  const sidebarMenu = sections.filter((entry) => getAllowedSection(entry, nextAccess))

  appStore.setState((state) => ({ ...state, access: nextAccess, sidebarMenu }))
}
