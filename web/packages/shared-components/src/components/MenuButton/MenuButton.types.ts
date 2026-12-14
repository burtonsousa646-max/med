import type { IconComponent } from '@carnica/graphics/types'
import type { ButtonProps } from '@carnica/ui-kit/types'
import type { ButtonHTMLAttributes } from 'react'

export interface MenuButtonProps
  extends
    Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color' | 'onClick'>,
    Pick<ButtonProps, 'onClick' | 'size' | 'loading' | 'view'> {
  icon: IconComponent
  hoverColor?: string
  'aria-label': string
}
