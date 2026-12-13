import { ThemeProvider } from '@carnica/ui-kit'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { AppLayoutPlaceholder } from './AppLayoutPlaceholder'

const meta = {
  title: 'Оболочка/Состояния AppLayout',
  component: AppLayoutPlaceholder,
  args: { state: 'denied' },
  decorators: [
    (Story) => (
      <ThemeProvider>
        <Story />
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof AppLayoutPlaceholder>
export default meta

type Story = StoryObj<typeof meta>
export const Denied: Story = {}
export const Missing: Story = { args: { state: 'missing' } }
export const Loading: Story = { args: { state: 'loading' } }
export const Unavailable: Story = { args: { state: 'error' } }
export const SignIn: Story = { args: { state: 'anonymous' } }
export const SessionError: Story = { args: { state: 'session-error' } }
