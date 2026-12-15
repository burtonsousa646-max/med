import { IconCloseRoundOutline } from '@carnica/graphics'
import { Flex } from '@carnica/layout'
import { Button } from '@carnica/ui-kit'

import { SidebarDesktop } from '../SidebarDesktop'
import * as styles from './SidebarMobile.css'
import type { SidebarMobileProps } from './SidebarMobile.types'
import { useSidebarMobile } from './useSidebarMobile'

/** Показывает мобильное меню поверх рабочего пространства. */
export function SidebarMobile({ onClose, onNavigate, ...sidebar }: SidebarMobileProps) {
  const { drawerRef, handleBackdropClick, handleCancel, handleNavigate } = useSidebarMobile(
    onClose,
    onNavigate,
  )

  return (
    <Flex
      tagName="dialog"
      ref={drawerRef}
      direction="column"
      gap={16}
      aria-label="Меню кабинета"
      className={styles.drawer}
      onCancel={handleCancel}
      onClick={handleBackdropClick}
    >
      <Flex justify="end">
        <Button
          onlyIcon
          iconLeft={IconCloseRoundOutline}
          view="secondary-on-secondary"
          size="s"
          aria-label="Закрыть меню"
          onClick={onClose}
        />
      </Flex>
      <SidebarDesktop {...sidebar} mobile onNavigate={handleNavigate} />
    </Flex>
  )
}
