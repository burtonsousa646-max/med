import { createRootRoute, Outlet } from '@tanstack/react-router'
import { EmptyState } from '../components/EmptyState'

export const Route = createRootRoute({ component: Outlet, notFoundComponent: EmptyState })
