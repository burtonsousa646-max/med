import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'

interface LayoutStoryRouterProps {
  root: () => ReactNode
  path?: string
  children?: ReactNode
}

export function LayoutStoryRouter({ root, path = '/', children }: LayoutStoryRouterProps) {
  const [router] = useState(() => {
    const route = createRootRoute({ component: root })
    const child = createRoute({ getParentRoute: () => route, path, component: () => children })
    return createRouter({
      routeTree: route.addChildren([child]),
      history: createMemoryHistory({ initialEntries: [path] }),
    })
  })

  return <RouterProvider router={router} />
}
