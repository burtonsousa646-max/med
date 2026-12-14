import { IconCloseRoundOutline } from '@carnica/graphics'
import { Flex } from '@carnica/layout'
import { Button, Title } from '@carnica/ui-kit'
import { useEffect, useRef } from 'react'
import * as styles from './NotificationsDrawer.css'
import type { NotificationsDrawerProps } from './NotificationsDrawer.types'

/** Показывает панель уведомлений, содержание которой подключается отдельной фичей. */
export function NotificationsDrawer({ onClose }: NotificationsDrawerProps) {
  const drawerRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const drawer = drawerRef.current
    drawer?.showModal()

    return () => {
      drawer?.close()
    }
  }, [])

  return (
    <Flex
      tagName="dialog"
      ref={drawerRef}
      className={styles.drawer}
      direction="column"
      gap={16}
      aria-label="Уведомления"
      onCancel={onClose}
    >
      <Flex align="center" justify="space-between">
        <Title titleTagName="h2" title="Уведомления" />
        <Button
          onlyIcon
          size="s"
          view="secondary-on-primary"
          iconLeft={IconCloseRoundOutline}
          aria-label="Закрыть уведомления"
          onClick={onClose}
        />
      </Flex>
    </Flex>
  )
}
