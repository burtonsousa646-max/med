import { useEffect, useRef, useState } from 'react'

/** Управляет открытием панели профиля. */
export function useProfile() {
  const [isOpen, setIsOpen] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (!isOpen) return

    const dialog = dialogRef.current
    dialog?.showModal()

    return () => {
      dialog?.close()
    }
  }, [isOpen])

  function handleToggle() {
    setIsOpen((current) => !current)
  }

  function handleClose() {
    setIsOpen(false)
  }

  return { isOpen, dialogRef, handleToggle, handleClose }
}
