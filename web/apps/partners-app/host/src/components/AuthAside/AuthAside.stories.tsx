import { ThemeProvider } from '@carnica/ui-kit'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { AuthAside } from './AuthAside'

const meta = {
  title: 'Partners App/Host/AuthAside',
  component: AuthAside,
  decorators: [
    (Story) => (
      <ThemeProvider>
        <Story />
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof AuthAside>
export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = { name: 'По умолчанию' }
