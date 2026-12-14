import { ThemeProvider } from '@carnica/ui-kit'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Profile } from './Profile'

const meta = {
  title: 'Partners App/Host/TopAppBar/Profile',
  component: Profile,
  decorators: [
    (Story) => (
      <ThemeProvider>
        <Story />
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof Profile>

export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = { name: 'По умолчанию' }
