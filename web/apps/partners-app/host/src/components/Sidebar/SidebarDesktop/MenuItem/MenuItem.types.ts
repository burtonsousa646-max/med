import type { IconComponent } from '@carnica/graphics/types'
import type { MouseEventHandler } from 'react'

export interface MenuItemProps {
  title: string
  href: string
  icon: IconComponent
  collapsed?: boolean
  active?: boolean
  onClick?: MouseEventHandler<HTMLAnchorElement>
}
