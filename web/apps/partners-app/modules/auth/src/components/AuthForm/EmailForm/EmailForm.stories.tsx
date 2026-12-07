import type { Meta, StoryObj } from '@storybook/react-vite'
import { EmailForm } from './EmailForm'
import { authDecorator } from '../../../../.storybook/authDecorator'

const meta = {
  title: 'Авторизация/Форма почты',
  component: EmailForm,
  decorators: [authDecorator],
  args: { email: '', onCodeRequested: () => undefined },
} satisfies Meta<typeof EmailForm>
export default meta
type Story = StoryObj<typeof meta>
export const Empty: Story = {}
export const Invalid: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'рабочая почта' }), 'неверный адрес')
    await userEvent.tab()
  },
}
export const Loading: Story = {
  args: { email: 'user@example.test' },
  parameters: { authScenario: 'loading' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'получить код' }))
  },
}
export const RequestError: Story = {
  args: { email: 'user@example.test' },
  parameters: { authScenario: 'error' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'получить код' }))
    await canvas.findByRole('alert')
  },
}
