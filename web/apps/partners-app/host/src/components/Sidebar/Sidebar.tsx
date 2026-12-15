import { IconShoppingBagOutline } from '@carnica/graphics'
import { Button } from '@carnica/ui-kit'
import { useSelector } from '@tanstack/react-store'
import { useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useBreakpoint } from '../../hooks/useBreakpoint'
import { useAppPathname } from '../../hooks/useAppPathname'
import { wideScreen } from '../../model/layout-breakpoint'
import { findSection } from '../../model/sections'
import type { SectionMetadata } from '../../model/sections.types'
import { appStore } from '../../store/appStore'
import { SidebarMobile } from './SidebarMobile'
import { SidebarDesktop } from './SidebarDesktop'
import type { SidebarProps } from './Sidebar.types'

const emptyMenu: readonly SectionMetadata[] = []

export function Sidebar({ collapsed, isShowMobile, onMobileClose, additional }: SidebarProps) {
  const items = useSelector(appStore, (state) => state.sidebarMenu ?? emptyMenu)
  const isDesktop = useBreakpoint(wideScreen)
  const pathname = useAppPathname()
  const navigate = useNavigate()

  useEffect(() => {
    // Закрытое меню не должно снова открыться после смены размера окна.
    if (isDesktop && isShowMobile) onMobileClose()
  }, [isDesktop, isShowMobile, onMobileClose])

  function handleNavigate(href: string) {
    void navigate({ href })
  }

  const menu = {
    items,
    active: findSection(pathname)?.id,
    additional: additional ?? (
      <Button
        tagName="a"
        href="/market"
        iconLeft={IconShoppingBagOutline}
        mode="inline"
        view="secondary"
      >
        Витрина предложений
      </Button>
    ),
    onNavigate: handleNavigate,
  }
  if (isDesktop) return <SidebarDesktop {...menu} collapsed={collapsed} />
  if (isShowMobile) return <SidebarMobile {...menu} onClose={onMobileClose} />

  return null
}
