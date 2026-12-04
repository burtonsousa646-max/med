import type { Meta, StoryObj } from '@storybook/react-vite'
import { RemoteError, RemoteLoading } from './index'

const meta = { title: 'Общее/Загрузка раздела', component: RemoteLoading } satisfies Meta<
  typeof RemoteLoading
>
export default meta
type Story = StoryObj<typeof meta>
export const Loading: Story = {}
export const Error: Story = { render: () => <RemoteError onRetry={() => undefined} /> }
