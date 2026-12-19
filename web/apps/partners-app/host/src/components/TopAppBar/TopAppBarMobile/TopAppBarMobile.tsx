import { IconBurgerMenu } from '@carnica/graphics'
import { Flex } from '@carnica/layout'
import { Button, Text } from '@carnica/ui-kit'

import * as styles from '../TopAppBar.css'
import type { TopAppBarMobileProps } from './TopAppBarMobile.types'

/** Отображает верхнюю панель и кнопку мобильного меню. */
export function TopAppBarMobile({
  title,
  isShowSidebarMobile,
  onSidebarMobileOpen,
  actions,
}: TopAppBarMobileProps) {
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
        iconLeft={IconBurgerMenu}
        aria-label="Открыть меню"
        aria-haspopup="dialog"
        aria-expanded={isShowSidebarMobile}
        onClick={onSidebarMobileOpen}
      />
      <Text variant="body-accent-medium" truncate>
        {title}
      </Text>
      {actions}
    </Flex>
  )
}
