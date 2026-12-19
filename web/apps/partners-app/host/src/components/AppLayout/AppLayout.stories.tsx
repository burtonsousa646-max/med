import { ThemeProvider } from '@carnica/ui-kit'
import { SessionProvider, type SessionState } from '@platform/web-session-context'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Store } from '@tanstack/react-store'
import { useSelector } from '@tanstack/react-store'
import { useEffect, useState } from 'react'
import { LayoutStoryRouter } from '../../../test/fixtures/LayoutStoryRouter'
import { appStore, initialAppState } from '../../store/appStore'
import { AppLayout } from './AppLayout'
import { AppLayoutPlaceholder } from './AppLayoutPlaceholder'

const user = { userId: 'storybook-user', canInvite: false }

function LayoutExample({ path }: { path?: string }) {
  const currentUser = useSelector(appStore, (state) => state.user)
  const [queryClient] = useState(() => {
    const client = new QueryClient({ defaultOptions: { queries: { refetchOnMount: false } } })
    client.setQueryData(['app-access', user.userId], {
      role: 'partner-employee',
      permissions: [],
      flags: {},
    })
    return client
  })
  const [session] = useState(() => new Store<SessionState>({ status: 'authenticated' }))

  useEffect(() => {
    const initialState = appStore.get()
    appStore.setState(() => ({ ...initialAppState, user }))
    return () => {
      appStore.setState(() => initialState)
    }
  }, [])

  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider
        store={session}
        user={currentUser}
        actions={{ onAuthenticated: () => Promise.resolve() }}
      >
        <LayoutStoryRouter root={AppLayout} path={path} />
      </SessionProvider>
    </QueryClientProvider>
  )
}

const meta = {
  title: 'Partners App/Host/AppLayout',
  component: AppLayout,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <ThemeProvider>
        <Story />
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof AppLayout>
export default meta

type Story = StoryObj<typeof meta>
export const EmptyWorkplace: Story = {
  name: 'Пустая рабочая область',
  render: () => <LayoutExample />,
}
export const LoadingAccess: Story = {
  name: 'Загрузка доступа',
  render: () => <AppLayoutPlaceholder state="loading" />,
}
export const UnavailableAccess: Story = {
  name: 'Ошибка загрузки доступа',
  render: () => <AppLayoutPlaceholder state="error" />,
}
export const DeniedSection: Story = {
  name: 'Нет доступа к разделу',
  render: () => <LayoutExample path="/stats" />,
}
export const MissingSection: Story = {
  name: 'Раздел не найден',
  render: () => <LayoutExample path="/unknown" />,
}
