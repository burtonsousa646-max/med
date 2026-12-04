import type { Meta, StoryObj } from '@storybook/react-vite'
import { SessionError } from './SessionError'

const meta = { title: 'Оболочка/Ошибка сессии', component: SessionError } satisfies Meta<
  typeof SessionError
>
export default meta
type Story = StoryObj<typeof meta>
export const Unavailable: Story = { args: { onRetry: () => undefined } }
