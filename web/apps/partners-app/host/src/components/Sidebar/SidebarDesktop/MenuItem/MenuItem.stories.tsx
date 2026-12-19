import { IconHomeOutline } from '@carnica/graphics'
import { ThemeProvider } from '@carnica/ui-kit'
import type { Meta, StoryObj } from '@storybook/react-vite'

import { MenuItem } from './MenuItem'

const meta = {
  title: 'Partners App/Host/Sidebar/SidebarDesktop/MenuItem',
  component: MenuItem,
  args: { title: 'главная', href: '/app/dashboard', icon: IconHomeOutline },
  decorators: [
    (Story) => (
      <ThemeProvider>
        <Story />
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof MenuItem>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = { name: 'Обычный' }
export const Active: Story = { name: 'Активный', args: { active: true } }
export const Collapsed: Story = { name: 'Свёрнутый', args: { collapsed: true } }
export const CollapsedActive: Story = {
  name: 'Свёрнутый активный',
  args: { collapsed: true, active: true },
}
export const Dark: Story = {
  name: 'Активный — тёмная тема',
  args: { active: true },
  decorators: [
    (Story) => (
      <ThemeProvider initialTheme="dark">
        <Story />
      </ThemeProvider>
    ),
  ],
}
