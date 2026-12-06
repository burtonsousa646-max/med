import { Outlet } from '@tanstack/react-router'
import { useSession } from '@platform/web-session-context'

export function DashboardLayout() {
  const { status } = useSession()
  if (status !== 'authenticated' && status !== 'refreshing') {
    return <main aria-busy="true">Проверяем доступ…</main>
  }
  return (
    <>
      <aside aria-label="Навигация личного кабинета">
        <nav aria-label="Разделы" />
      </aside>
      <main>
        <Outlet />
      </main>
    </>
  )
}
