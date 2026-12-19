import { ThemeProvider } from '@carnica/ui-kit'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { AuthLayout } from './AuthLayout'

const meta = {
  title: 'Partners App/Host/AuthLayout',
  component: AuthLayout,
  decorators: [
    (Story) => (
      <ThemeProvider>
        <Story />
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof AuthLayout>
export default meta
type Story = StoryObj<typeof meta>
export const Loading: Story = { name: 'Загрузка' }
