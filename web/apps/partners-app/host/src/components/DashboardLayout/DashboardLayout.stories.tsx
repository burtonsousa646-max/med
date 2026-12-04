import type { Meta, StoryObj } from '@storybook/react-vite'
import { DashboardLayoutView } from './DashboardLayoutView'

const meta = {
  title: 'Оболочка/Личный кабинет',
  component: DashboardLayoutView,
  args: { onRetry: () => undefined, children: 'Содержимое кабинета' },
} satisfies Meta<typeof DashboardLayoutView>
export default meta
type Story = StoryObj<typeof meta>
export const Checking: Story = { args: { status: 'checking', user: null } }
export const Unavailable: Story = { args: { status: 'error', user: null } }
export const Authenticated: Story = {
  args: { status: 'authenticated', user: { userId: 'user-1' } },
}
export const Refreshing: Story = { args: { status: 'refreshing', user: { userId: 'user-1' } } }
export const RefreshUnavailable: Story = { args: { status: 'error', user: { userId: 'user-1' } } }
