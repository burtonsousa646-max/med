import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
} from '@tanstack/react-router'
import { AppLayout } from '../../components/AppLayout'
import { EmptyState } from '../../components/EmptyState'

const root = createRootRoute({ notFoundComponent: EmptyState })
const auth = createRoute({
  getParentRoute: () => root,
  path: '/auth',
  component: lazyRouteComponent(() => import('../../components/AuthLayout'), 'AuthLayout'),
})
const app = createRoute({ getParentRoute: () => root, id: 'app', component: AppLayout })
const home = createRoute({ getParentRoute: () => app, path: '/' })
const section = createRoute({ getParentRoute: () => app, path: '$' })
const routeTree = root.addChildren([auth, app.addChildren([home, section])])

export const router = createRouter({ routeTree, basepath: '/app' })

export function navigateAfterLogin(href: string) {
  return router.navigate({ href })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
