import { useEffect, useRef, type SyntheticEvent } from 'react'

/** Открывает модальную панель и возвращает фокус после её закрытия. */
export function useProfileDrawer(onClose: () => void) {
  const drawerRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const trigger = document.activeElement
    const drawer = drawerRef.current
    drawer?.showModal()

    return () => {
      drawer?.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
    }
  }, [])

  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault()
    onClose()
  }

  return { drawerRef, handleCancel }
}
