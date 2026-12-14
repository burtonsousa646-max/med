import { Button } from '@carnica/ui-kit'

import * as styles from './MenuButton.css'
import type { MenuButtonProps } from './MenuButton.types'

/** Кнопка меню с настраиваемым цветом фона при наведении. */
export function MenuButton({
  icon,
  hoverColor,
  view = 'secondary-on-tertiary',
  className,
  style,
  ...props
}: MenuButtonProps) {
  const buttonStyle = {
    ...style,
    '--menu-button-hover-background': hoverColor,
  }

  return (
    <Button
      {...props}
      onlyIcon
      view={view}
      iconLeft={icon}
      className={[styles.button, className].filter(Boolean).join(' ')}
      style={buttonStyle}
    />
  )
}
