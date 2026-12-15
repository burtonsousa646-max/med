import type { Meta, StoryObj } from '@storybook/react-vite'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'

import { EmptyState } from './EmptyState'

const rootRoute = createRootRoute({ component: EmptyState })
const router = createRouter({
  routeTree: rootRoute,
  history: createMemoryHistory({ initialEntries: ['/'] }),
})
const meta = {
  title: 'Partners App/Host/EmptyState',
  component: EmptyState,
} satisfies Meta<typeof EmptyState>
export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = {
  name: 'По умолчанию',
  render: () => <RouterProvider router={router} />,
}
