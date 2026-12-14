import { IconUserOutline } from '@carnica/graphics'
import { Avatar, Button } from '@carnica/ui-kit'
import { useProfile } from './useProfile'

/** Открывает панель профиля пользователя. */
export function Profile() {
  const { isOpen, dialogRef, handleToggle, handleClose } = useProfile()

  return (
    <>
      <Avatar
        size="m"
        icon={IconUserOutline}
        aria-label="Профиль"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={handleToggle}
      />
      {isOpen && (
        <dialog ref={dialogRef} aria-label="Профиль" onCancel={handleClose}>
          <Button onClick={handleClose}>Закрыть</Button>
        </dialog>
      )}
    </>
  )
}
