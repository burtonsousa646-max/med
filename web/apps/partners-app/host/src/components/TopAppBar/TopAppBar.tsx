import { Flex } from '@carnica/layout'

import { useAppPathname } from '../../hooks/useAppPathname'
import { useBreakpoint } from '../../hooks/useBreakpoint'
import { wideScreen } from '../../model/layout-breakpoint'
import { findSection } from '../../modules/sections'
import { NotificationsButton } from './NotificationsButton'
import { Profile } from './Profile'
import { ThemeSwitcherButton } from './ThemeSwitcherButton'
import * as styles from './TopAppBar.css'
import type { TopAppBarProps } from './TopAppBar.types'
import { TopAppBarDesktop } from './TopAppBarDesktop'
import { TopAppBarMobile } from './TopAppBarMobile'

/** Выбирает представление верхней панели по ширине экрана. */
export function TopAppBar({
  sidebarCollapsed,
  onSidebarToggle,
  onSidebarMobileOpen,
  isShowSidebarMobile,
}: TopAppBarProps) {
  const isDesktop = useBreakpoint(wideScreen)
  const title = findSection(useAppPathname())?.title || 'Кабинет партнёра'
  const actions = (
    <Flex align="center" gap={8} className={styles.actions}>
      <ThemeSwitcherButton />
      <NotificationsButton />
      <Profile />
    </Flex>
  )

  if (isDesktop) {
    return (
      <TopAppBarDesktop
        title={title}
        sidebarCollapsed={sidebarCollapsed}
        onSidebarToggle={onSidebarToggle}
        actions={actions}
      />
    )
  }

  return (
    <TopAppBarMobile
      title={title}
      isShowSidebarMobile={isShowSidebarMobile}
      onSidebarMobileOpen={onSidebarMobileOpen}
      actions={actions}
    />
  )
}
