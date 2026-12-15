import { Flex } from '@carnica/layout'
import { Text } from '@carnica/ui-kit'
import { useThemeContext } from '@carnica/ui-kit/modules'

import * as styles from './MenuItem.css'
import type { MenuItemProps } from './MenuItem.types'

/** Отображает ссылку на раздел в обычном или свёрнутом меню. */
export function MenuItem({
  title,
  href,
  icon: Icon,
  collapsed = false,
  active = false,
  onClick,
}: MenuItemProps) {
  const [theme] = useThemeContext()
  const activeIconColor =
    (theme === 'light' && 'var(--color-brand-primary)') || 'var(--color-icon-primary-invert)'

  return (
    <Flex
      tagName="a"
      href={href}
      align="center"
      gap={Number(!collapsed) * 12}
      aria-label={(collapsed && title) || undefined}
      aria-current={(active && 'page') || undefined}
      title={(collapsed && title) || undefined}
      className={[styles.item, collapsed && styles.collapsed, active && styles.active]
        .filter(Boolean)
        .join(' ')}
      onClick={onClick}
    >
      <Icon size={20} customColor={(active && activeIconColor) || undefined} />
      {!collapsed && (
        <Text variant="body-paragraph-small" color={(active && 'primary-invert') || 'primary'}>
          {title}
        </Text>
      )}
    </Flex>
  )
}
