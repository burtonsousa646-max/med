import { ThemeProvider } from '@carnica/ui-kit'
import { ApiProvider, type Client } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'
import { SessionProvider, type SessionState } from '@platform/web-session-context'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Store } from '@tanstack/react-store'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { AuthForm } from './AuthForm'

const api = {
  POST: () => Promise.resolve({ response: new Response(null, { status: 202 }) }),
} as unknown as Client<paths>
const sessionStore = new Store<SessionState>({ api, status: 'anonymous' })
const appStore = new Store<{ user: { userId: string } | null }>({ user: null })
const queryClient = new QueryClient()
const actions = { onAuthenticated: () => Promise.resolve() }
const meta = {
  title: 'Partners App/Modules/Auth/AuthForm',
  component: AuthForm,
  decorators: [
    (Story) => (
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <ApiProvider client={api}>
            <SessionProvider store={sessionStore} appStore={appStore} actions={actions}>
              <Story />
            </SessionProvider>
          </ApiProvider>
        </QueryClientProvider>
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof AuthForm>
export default meta
type Story = StoryObj<typeof meta>
export const Email: Story = { name: 'Ввод почты' }
