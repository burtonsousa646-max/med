import { ThemeProvider } from '@carnica/ui-kit'
import { SessionProvider, type SessionState } from '@platform/web-session-context'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Store } from '@tanstack/react-store'
import { useEffect, useState, type ReactNode } from 'react'
import { LayoutStoryRouter } from '../../../test/fixtures/LayoutStoryRouter'
import { api } from '../../api'
import { sectionMetadata } from '../../model/sections'
import { appStore, initialAppState } from '../../store/appStore'
import { AppLayout } from './AppLayout'
import { AppLayoutPlaceholder } from './AppLayoutPlaceholder'

const user = { userId: 'storybook-user', canInvite: false }

function ExampleContent({ children, emptyMenu }: { children?: ReactNode; emptyMenu?: boolean }) {
  useEffect(() => {
    appStore.setState((state) => ({ ...state, sidebarMenu: (!emptyMenu && sectionMetadata) || [] }))
  }, [emptyMenu])
  return children
}

function LayoutExample({
  children,
  path,
  emptyMenu,
}: {
  children?: ReactNode
  path?: string
  emptyMenu?: boolean
}) {
  const [queryClient] = useState(() => {
    const client = new QueryClient({ defaultOptions: { queries: { refetchOnMount: false } } })
    client.setQueryData(['app-access', user.userId], {
      role: 'partner-employee',
      permissions: [],
      flags: {},
    })
    return client
  })
  const [session] = useState(() => new Store<SessionState>({ api, status: 'authenticated' }))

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
        appStore={appStore}
        actions={{ onAuthenticated: () => Promise.resolve() }}
      >
        <LayoutStoryRouter root={AppLayout} path={path}>
          <ExampleContent emptyMenu={emptyMenu}>{children}</ExampleContent>
        </LayoutStoryRouter>
      </SessionProvider>
    </QueryClientProvider>
  )
}

const meta = {
  title: 'Оболочка/App Layout',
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
export const EmptyWorkplace: Story = { render: () => <LayoutExample /> }
export const ActiveSection: Story = {
  render: () => <LayoutExample path="/stats">Содержимое раздела</LayoutExample>,
}
export const LoadingAccess: Story = {
  render: () => <AppLayoutPlaceholder state="loading" fullPage />,
}
export const UnavailableAccess: Story = {
  render: () => <AppLayoutPlaceholder state="error" fullPage />,
}
export const DeniedSection: Story = {
  render: () => (
    <LayoutExample emptyMenu path="/stats">
      <AppLayoutPlaceholder state="denied" />
    </LayoutExample>
  ),
}
export const MissingSection: Story = {
  render: () => (
    <LayoutExample>
      <AppLayoutPlaceholder state="missing" />
    </LayoutExample>
  ),
}
