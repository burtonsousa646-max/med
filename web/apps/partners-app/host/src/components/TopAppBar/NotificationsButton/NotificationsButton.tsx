import { IconBellOutline } from '@carnica/graphics'
import { MenuButton } from '@platform/shared-components'
import { NotificationsDrawer } from './NotificationsDrawer'
import { useNotificationsButton } from './useNotificationsButton'

/** Открывает панель уведомлений. */
export function NotificationsButton() {
  const { isOpen, handleOpen, handleClose } = useNotificationsButton()

  return (
    <>
      <MenuButton
        size="m"
        view="secondary-on-tertiary"
        icon={IconBellOutline}
        aria-label="Уведомления"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={handleOpen}
      />
      {isOpen && <NotificationsDrawer onClose={handleClose} />}
    </>
  )
}
