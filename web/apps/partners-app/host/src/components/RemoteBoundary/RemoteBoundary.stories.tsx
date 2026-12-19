import type { Meta, StoryObj } from '@storybook/react-vite'
import { RemoteError, RemoteLoading } from './index'

const meta = {
  title: 'Partners App/Host/RemoteBoundary',
  component: RemoteLoading,
} satisfies Meta<typeof RemoteLoading>
export default meta
type Story = StoryObj<typeof meta>
export const Loading: Story = { name: 'Загрузка' }
export const Error: Story = {
  name: 'Ошибка загрузки',
  render: () => <RemoteError onRetry={() => undefined} />,
}
