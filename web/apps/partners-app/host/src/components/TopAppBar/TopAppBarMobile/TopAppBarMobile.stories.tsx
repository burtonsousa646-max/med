import { Flex } from '@carnica/layout'
import { ThemeProvider } from '@carnica/ui-kit'
import type { Meta, StoryObj } from '@storybook/react-vite'

import { NotificationsButton } from '../NotificationsButton'
import { Profile } from '../Profile'
import { ThemeSwitcherButton } from '../ThemeSwitcherButton'
import { TopAppBarMobile } from './TopAppBarMobile'

const meta = {
  title: 'Partners App/Host/TopAppBar/TopAppBarMobile',
  component: TopAppBarMobile,
  tags: ['mobile-visual'],
  args: {
    title: 'Кабинет партнёра',
    isShowSidebarMobile: false,
    onSidebarMobileOpen: () => undefined,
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
} satisfies Meta<typeof TopAppBarMobile>

export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = { name: 'Меню закрыто' }
export const MenuOpen: Story = { name: 'Меню открыто', args: { isShowSidebarMobile: true } }
