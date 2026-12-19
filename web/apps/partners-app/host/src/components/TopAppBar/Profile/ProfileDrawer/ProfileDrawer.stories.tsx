import { Flex } from '@carnica/layout'
import { ThemeProvider } from '@carnica/ui-kit'
import type { Meta, StoryObj } from '@storybook/react-vite'

import { ProfileDrawer } from './ProfileDrawer'

const meta = {
  title: 'Partners App/Host/TopAppBar/Profile/ProfileDrawer',
  component: ProfileDrawer,
  args: { onClose: () => undefined },
  decorators: [
    (Story) => (
      <ThemeProvider>
        <Flex style={{ minHeight: '100dvh' }}>
          <Story />
        </Flex>
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof ProfileDrawer>

export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = { name: 'Открытая панель' }
