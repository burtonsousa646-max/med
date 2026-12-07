import { ThemeProvider } from '@carnica/ui-kit'
import { ApiProvider, type Client } from '@platform/api-client'
import type { paths } from '@platform/api-client/generated/platform'
import { SessionProvider, type SessionState } from '@platform/web-session-context'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Store } from '@tanstack/react-store'
import type { Decorator } from '@storybook/react-vite'

export const authDecorator: Decorator = (Story, context) => {
  const scenario = context.parameters.authScenario as 'loading' | 'error' | undefined
  const post = (_path: string, { body }: { body: { code?: string } }) => {
    if (scenario === 'loading') return new Promise(() => undefined)
    if (scenario === 'error')
      return Promise.resolve({
        response: new Response(null, { status: 400 }),
        error: {
          code: 'invalid_request',
          message: body.code ? 'Неверный или истёкший код.' : 'Сервис временно недоступен.',
        },
      })
    return Promise.resolve({ response: new Response(null, { status: body.code ? 204 : 202 }) })
  }
  const api = { POST: post } as unknown as Client<paths>
  const store = new Store<SessionState>({ api, status: 'anonymous' })
  const appStore = new Store<{ user: { userId: string } | null }>({ user: null })
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ApiProvider client={api}>
          <SessionProvider
            store={store}
            appStore={appStore}
            actions={{ onAuthenticated: () => Promise.resolve() }}
          >
            <Story />
          </SessionProvider>
        </ApiProvider>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
