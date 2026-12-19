import type { Meta, StoryObj } from '@storybook/react-vite'
import { EmailForm } from './EmailForm'
import { authDecorator } from '../../../../.storybook/authDecorator'

const meta = {
  title: 'Partners App/Modules/Auth/AuthForm/EmailForm',
  component: EmailForm,
  decorators: [authDecorator],
  args: { email: '', onCodeRequested: () => undefined },
} satisfies Meta<typeof EmailForm>
export default meta
type Story = StoryObj<typeof meta>
export const Empty: Story = { name: 'Пустое состояние' }
export const Invalid: Story = {
  name: 'Некорректная почта',
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'рабочая почта' }), 'неверный адрес')
    await userEvent.tab()
  },
}
export const Loading: Story = {
  name: 'Загрузка',
  args: { email: 'user@example.test' },
  parameters: { authScenario: 'loading' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'получить код' }))
  },
}
export const RequestError: Story = {
  name: 'Ошибка запроса',
  args: { email: 'user@example.test' },
  parameters: { authScenario: 'error' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'получить код' }))
    await canvas.findByRole('alert')
  },
}
