import { IconUserOutline } from '@carnica/graphics'
import { Avatar } from '@carnica/ui-kit'

import { ProfileDrawer } from './ProfileDrawer'
import { useProfile } from './useProfile'

/** Открывает панель профиля пользователя. */
export function Profile() {
  const { isOpen, handleOpen, handleClose, handleKeyDown } = useProfile()

  return (
    <>
      <Avatar
        size="m"
        icon={IconUserOutline}
        role="button"
        tabIndex={0}
        aria-label="Открыть профиль"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={handleOpen}
        onKeyDown={handleKeyDown}
      />
      {isOpen && <ProfileDrawer onClose={handleClose} />}
    </>
  )
}
