import type { Meta, StoryObj } from '@storybook/react-vite'
import { DashboardLayout } from './DashboardLayout'

const meta = {
  title: 'Оболочка/Личный кабинет',
  component: DashboardLayout,
  args: { children: 'Содержимое кабинета' },
} satisfies Meta<typeof DashboardLayout>
export default meta
type Story = StoryObj<typeof meta>
export const Authenticated: Story = {}
