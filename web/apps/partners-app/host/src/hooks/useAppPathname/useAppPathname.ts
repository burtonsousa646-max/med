import { useLocation } from '@tanstack/react-router'

/** Приводит путь к виду с префиксом /app для сравнения с адресами разделов. */
export function useAppPathname() {
  return useLocation({
    select: ({ pathname }) =>
      pathname === '/app' || pathname.startsWith('/app/') ? pathname : '/app' + pathname,
  })
}
