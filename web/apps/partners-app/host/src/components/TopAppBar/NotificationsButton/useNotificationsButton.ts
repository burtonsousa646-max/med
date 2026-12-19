import { useState } from 'react'

/** Управляет открытием панели уведомлений. */
export function useNotificationsButton() {
  const [isOpen, setIsOpen] = useState(false)

  function handleOpen() {
    setIsOpen(true)
  }

  function handleClose() {
    setIsOpen(false)
  }

  return { isOpen, handleOpen, handleClose }
}
