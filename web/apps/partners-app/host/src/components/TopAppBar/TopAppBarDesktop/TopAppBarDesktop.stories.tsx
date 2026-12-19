import { Flex } from '@carnica/layout'
import { ThemeProvider } from '@carnica/ui-kit'
import type { Meta, StoryObj } from '@storybook/react-vite'

import { NotificationsButton } from '../NotificationsButton'
import { Profile } from '../Profile'
import { ThemeSwitcherButton } from '../ThemeSwitcherButton'
import { TopAppBarDesktop } from './TopAppBarDesktop'

const meta = {
  title: 'Partners App/Host/TopAppBar/TopAppBarDesktop',
  component: TopAppBarDesktop,
  args: {
    title: 'Кабинет партнёра',
    sidebarCollapsed: false,
    onSidebarToggle: () => undefined,
    actions: (
      <Flex align="center" gap={8} style={{ marginLeft: 'auto' }}>
        <ThemeSwitcherButton />
        <NotificationsButton />
        <Profile />
      </Flex>
    ),
  },
  decorators: [
    (Story) => (
      <ThemeProvider>
        <Story />
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof TopAppBarDesktop>

export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = { name: 'Обычное состояние' }
export const Collapsed: Story = { name: 'Свёрнутый Sidebar', args: { sidebarCollapsed: true } }
