import { createRouter } from '@tanstack/react-router'
import { routeTree } from '../../routeTree.gen'

export const router = createRouter({ routeTree, basepath: '/app' })

export function navigateAfterLogin(href: string) {
  return router.navigate({ href })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
