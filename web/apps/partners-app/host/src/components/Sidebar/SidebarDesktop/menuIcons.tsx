import {
  IconBankOutline,
  IconChartAltOutline,
  IconHomeOutline,
  IconSendOutline,
} from '@carnica/graphics'
import type { IconComponent } from '@carnica/graphics/types'

import type { SectionId } from '../../../model/sections.types'

const icons: Record<SectionId, IconComponent> = {
  dashboard: IconHomeOutline,
  'my-campaigns': IconSendOutline,
  stats: IconChartAltOutline,
  organization: IconBankOutline,
}

/** Создаёт иконку пункта меню с одинаковым размером в обоих состояниях Sidebar. */
export function getMenuIcon(id: SectionId): IconComponent {
  const Icon = icons[id]

  return (props) => <Icon {...props} size={20} />
}
