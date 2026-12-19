import { IconArrowsLeft } from '@carnica/graphics'
import { Flex } from '@carnica/layout'
import { Button, Text } from '@carnica/ui-kit'

import * as styles from '../TopAppBar.css'
import type { TopAppBarDesktopProps } from './TopAppBarDesktop.types'

/** Отображает верхнюю панель и управление боковой панелью на desktop. */
export function TopAppBarDesktop({
  title,
  sidebarCollapsed,
  onSidebarToggle,
  actions,
}: TopAppBarDesktopProps) {
  return (
    <Flex
      tagName="header"
      aria-label="Верхняя панель"
      align="center"
      gap={8}
      className={styles.top}
    >
      <Button
        onlyIcon
        size="s"
        view="secondary-on-primary"
        iconLeft={IconArrowsLeft}
        className={(sidebarCollapsed && styles.expandIcon) || undefined}
        aria-label={(sidebarCollapsed && 'Развернуть боковую панель') || 'Свернуть боковую панель'}
        aria-expanded={!sidebarCollapsed}
        onClick={onSidebarToggle}
      />
      <Text variant="body-accent-medium" truncate>
        {title}
      </Text>
      {actions}
    </Flex>
  )
}
