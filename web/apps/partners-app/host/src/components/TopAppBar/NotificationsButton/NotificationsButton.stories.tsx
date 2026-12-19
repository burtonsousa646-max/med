import { ThemeProvider } from '@carnica/ui-kit'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { NotificationsButton } from './NotificationsButton'

const meta = {
  title: 'Partners App/Host/TopAppBar/NotificationsButton',
  component: NotificationsButton,
  decorators: [
    (Story) => (
      <ThemeProvider>
        <Story />
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof NotificationsButton>

export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = { name: 'По умолчанию' }
