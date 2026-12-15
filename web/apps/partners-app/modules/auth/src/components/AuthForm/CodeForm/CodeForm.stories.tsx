import type { Meta, StoryObj } from '@storybook/react-vite'
import { CodeForm } from './CodeForm'
import { authDecorator } from '../../../../.storybook/authDecorator'

const meta = {
  title: 'Partners App/Modules/Auth/AuthForm/CodeForm',
  component: CodeForm,
  decorators: [authDecorator],
  args: {
    email: 'user@example.test',
    onChangeEmail: () => undefined,
  },
} satisfies Meta<typeof CodeForm>
export default meta
type Story = StoryObj<typeof meta>
export const Empty: Story = { name: 'Пустое состояние' }
export const RequestError: Story = {
  name: 'Ошибка запроса',
  parameters: { authScenario: 'error' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'код из письма' }), '123456')
    await userEvent.click(canvas.getByRole('button', { name: 'подтвердить' }))
    await canvas.findByRole('alert')
  },
}
export const Loading: Story = {
  name: 'Загрузка',
  parameters: { authScenario: 'loading' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'код из письма' }), '123456')
    await userEvent.click(canvas.getByRole('button', { name: 'подтвердить' }))
  },
}
export const Resent: Story = {
  name: 'Код отправлен повторно',
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Получить код повторно' }))
    await canvas.findByRole('status')
  },
}
