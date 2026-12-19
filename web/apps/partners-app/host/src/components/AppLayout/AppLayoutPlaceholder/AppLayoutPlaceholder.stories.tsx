import { ThemeProvider } from '@carnica/ui-kit'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { AppLayoutPlaceholder } from './AppLayoutPlaceholder'

const meta = {
  title: 'Partners App/Host/AppLayout/AppLayoutPlaceholder',
  component: AppLayoutPlaceholder,
  args: { state: 'loading' },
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
export const Missing: Story = { name: 'Раздел не найден', args: { state: 'missing' } }
export const Loading: Story = { name: 'Загрузка' }
export const Unavailable: Story = { name: 'Ошибка загрузки', args: { state: 'error' } }
export const SignIn: Story = { name: 'Требуется вход', args: { state: 'anonymous' } }
export const SessionError: Story = { name: 'Ошибка сессии', args: { state: 'session-error' } }
