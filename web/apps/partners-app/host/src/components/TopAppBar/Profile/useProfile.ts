import { useState, type KeyboardEvent } from 'react'

/** Управляет открытием панели профиля. */
export function useProfile() {
  const [isOpen, setIsOpen] = useState(false)

  function handleOpen() {
    setIsOpen(true)
  }

  function handleClose() {
    setIsOpen(false)
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Enter' && event.key !== ' ') return

    event.preventDefault()
    handleOpen()
  }

  return { isOpen, handleOpen, handleClose, handleKeyDown }
}
