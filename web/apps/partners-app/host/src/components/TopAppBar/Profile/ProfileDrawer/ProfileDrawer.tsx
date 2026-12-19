import { IconCloseRoundOutline } from '@carnica/graphics'
import { Flex } from '@carnica/layout'
import { Button, Title } from '@carnica/ui-kit'

import * as styles from './ProfileDrawer.css'
import type { ProfileDrawerProps } from './ProfileDrawer.types'
import { useProfileDrawer } from './useProfileDrawer'

/** Показывает панель профиля; её содержимое подключается отдельной фичей. */
export function ProfileDrawer({ onClose }: ProfileDrawerProps) {
  const { drawerRef, handleCancel } = useProfileDrawer(onClose)

  return (
    <Flex
      tagName="dialog"
      ref={drawerRef}
      className={styles.drawer}
      direction="column"
      gap={16}
      aria-label="Профиль"
      onCancel={handleCancel}
    >
      <Flex align="center" justify="space-between">
        <Title titleTagName="h2" title="Профиль" />
        <Button
          onlyIcon
          size="s"
          view="secondary-on-primary"
          iconLeft={IconCloseRoundOutline}
          aria-label="Закрыть профиль"
          onClick={onClose}
        />
      </Flex>
    </Flex>
  )
}
