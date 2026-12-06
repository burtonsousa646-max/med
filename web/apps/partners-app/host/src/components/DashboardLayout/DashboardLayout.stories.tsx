import type { Meta, StoryObj } from '@storybook/react-vite'
import { SessionProvider } from '@platform/web-session-context'
import type { SessionState } from '@platform/web-session-context'
import { api } from '../../api'
import { DashboardLayout } from './DashboardLayout'

const state: SessionState = { api, status: 'checking', user: null }
const store = { get: () => state, subscribe: () => ({ unsubscribe: () => undefined }) }
const meta = {
  title: 'Оболочка/Личный кабинет',
  component: DashboardLayout,
  decorators: [
    (Story) => (
      <SessionProvider store={store} actions={{ onAuthenticated: () => Promise.resolve() }}>
        <Story />
      </SessionProvider>
    ),
  ],
} satisfies Meta<typeof DashboardLayout>
export default meta
type Story = StoryObj<typeof meta>
export const Checking: Story = {}
