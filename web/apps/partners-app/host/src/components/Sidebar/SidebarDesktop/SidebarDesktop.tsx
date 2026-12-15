import { Flex } from '@carnica/layout'
import { Divider } from '@carnica/ui-kit'
import { Logo } from '@platform/shared-components'

import type { SidebarDesktopProps } from './SidebarDesktop.types'
import * as styles from './SidebarDesktop.css'
import { getMenuIcon } from './menuIcons'
import { MenuItem } from './MenuItem'
import { useSidebarDesktop } from './useSidebarDesktop'

/** Приводит название раздела к строчным буквам для меню. */
function formatMenuTitle(title: string) {
  return title.toLocaleLowerCase('ru-RU')
}

export function SidebarDesktop({
  items,
  active,
  additional,
  onNavigate,
  mobile,
  collapsed,
}: SidebarDesktopProps) {
  const { handleItemClick } = useSidebarDesktop(onNavigate)
  const viewClass = (mobile && styles.content) || (collapsed && styles.collapsed) || styles.desktop

  return (
    <Flex
      tagName="aside"
      direction="column"
      grow={(mobile && 1) || 0}
      shrink={0}
      gap={16}
      className={viewClass}
    >
      <Logo collapsed={collapsed} />
      <Divider className={styles.divider} />
      <Flex
        tagName="nav"
        aria-label="Основная навигация"
        direction="column"
        align={(collapsed && 'center') || 'stretch'}
        gap={8}
        className={styles.navigation}
      >
        {items.map(({ id, title, href }) => (
          <MenuItem
            key={id}
            href={href}
            title={formatMenuTitle(title)}
            icon={getMenuIcon(id)}
            collapsed={collapsed}
            active={active === id}
            onClick={handleItemClick}
          />
        ))}
      </Flex>
      {!collapsed && additional !== null && additional !== undefined && (
        <Flex
          tagName="section"
          aria-label="Дополнительно"
          direction="column"
          gap={8}
          className={styles.additional}
        >
          {additional}
        </Flex>
      )}
    </Flex>
  )
}
