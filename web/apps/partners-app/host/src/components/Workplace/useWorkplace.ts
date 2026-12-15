import { useSelector } from '@tanstack/react-store'
import { useEffect, useRef } from 'react'

import { useAppPathname } from '../../hooks/useAppPathname'
import { getAllowedSection, findSection } from '../../modules/sections'
import { appStore } from '../../store/appStore'

/** Выбирает доступный раздел и переводит фокус в рабочую область при навигации. */
export function useWorkplace() {
  const pathname = useAppPathname()
  const access = useSelector(appStore, (state) => state.access)
  const workplaceRef = useRef<HTMLElement>(null)
  const priorPathRef = useRef(pathname)

  useEffect(() => {
    // Фокус переносится при переходе между разделами и остаётся на месте при первом открытии.
    if (priorPathRef.current === pathname) return

    priorPathRef.current = pathname
    workplaceRef.current?.focus()
  }, [pathname])

  const section = findSection(pathname)
  const allowedSection = section && getAllowedSection(section, access)
  const isMissingSection = !section && pathname !== '/app' && pathname !== '/app/'

  return { workplaceRef, section, allowedSection, isMissingSection }
}
