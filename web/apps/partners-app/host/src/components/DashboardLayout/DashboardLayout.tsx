import { Outlet } from '@tanstack/react-router'
import type { DashboardLayoutProps } from './DashboardLayout.types'

export function DashboardLayout({ children }: DashboardLayoutProps) {
  return (
    <>
      <aside aria-label="Навигация личного кабинета">
        <nav aria-label="Разделы" />
      </aside>
      <main>
        <h1>Личный кабинет</h1>
        {children ?? <Outlet />}
      </main>
    </>
  )
}
