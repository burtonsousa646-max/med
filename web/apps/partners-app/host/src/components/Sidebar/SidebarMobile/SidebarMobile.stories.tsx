import { ThemeProvider } from '@carnica/ui-kit'
import { Flex } from '@carnica/layout'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { sectionMetadata } from '../../../model/sections'
import { SidebarMobile } from './SidebarMobile'

const meta = {
  title: 'Partners App/Host/Sidebar/SidebarMobile',
  component: SidebarMobile,
  tags: ['mobile-visual'],
  args: { items: sectionMetadata, active: 'stats', onClose: () => undefined },
  decorators: [
    (Story) => (
      <ThemeProvider>
        <Flex style={{ minHeight: '100dvh' }}>
          <Story />
        </Flex>
      </ThemeProvider>
    ),
  ],
  parameters: { viewport: { defaultViewport: 'mobile1' } },
} satisfies Meta<typeof SidebarMobile>

export default meta
type Story = StoryObj<typeof meta>
export const DrawerMenu: Story = { name: 'Открытое меню' }
export const Dark: Story = {
  name: 'Открытое меню — тёмная тема',
  decorators: [
    (Story) => (
      <ThemeProvider initialTheme="dark">
        <Story />
      </ThemeProvider>
    ),
  ],
}
