import { Flex } from '@carnica/layout'
import { Sidebar } from '../Sidebar'
import { TopAppBar } from '../TopAppBar'
import { Workplace } from '../Workplace'
import * as styles from './AppLayout.css'
import { AppLayoutPlaceholder } from './AppLayoutPlaceholder'
import { useAppLayout } from './useAppLayout'

/**
 * Показывает каркас кабинета или полноэкранную заглушку.
 */
export function AppLayout() {
  const layout = useAppLayout()

  if (layout.kind === 'leaving') return null
  if (layout.kind === 'placeholder') {
    return <AppLayoutPlaceholder {...layout.placeholder} />
  }

  return (
    <Flex gap={12} className={styles.shell}>
      <Sidebar
        collapsed={layout.sidebarCollapsed}
        isShowMobile={layout.isShowSidebarMobile}
        onMobileClose={layout.onSidebarMobileClose}
      />
      <Flex direction="column" grow={1} gap={8} className={styles.mainColumn}>
        <TopAppBar
          sidebarCollapsed={layout.sidebarCollapsed}
          onSidebarToggle={layout.onSidebarToggle}
          onSidebarMobileOpen={layout.onSidebarMobileOpen}
          isShowSidebarMobile={layout.isShowSidebarMobile}
        />
        <Workplace />
      </Flex>
    </Flex>
  )
}
