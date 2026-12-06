import { createFileRoute } from '@tanstack/react-router'
import { withAuth } from '../HOC/withAuth'
import { DashboardLayout } from '../components/DashboardLayout'

export const Route = createFileRoute('/dashboard')({ component: withAuth(DashboardLayout) })
