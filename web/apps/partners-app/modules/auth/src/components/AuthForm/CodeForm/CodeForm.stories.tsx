import type { Meta, StoryObj } from '@storybook/react-vite'
import { CodeForm } from './CodeForm'
import { authDecorator } from '../../../../.storybook/authDecorator'

const meta = {
  title: 'Авторизация/Форма кода',
  component: CodeForm,
  decorators: [authDecorator],
  args: {
    email: 'user@example.test',
    onChangeEmail: () => undefined,
  },
} satisfies Meta<typeof CodeForm>
export default meta
type Story = StoryObj<typeof meta>
export const Empty: Story = {}
export const RequestError: Story = {
  parameters: { authScenario: 'error' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'код из письма' }), '123456')
    await userEvent.click(canvas.getByRole('button', { name: 'подтвердить' }))
    await canvas.findByRole('alert')
  },
}
export const Loading: Story = {
  parameters: { authScenario: 'loading' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'код из письма' }), '123456')
    await userEvent.click(canvas.getByRole('button', { name: 'подтвердить' }))
  },
}
export const Resent: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Получить код повторно' }))
    await canvas.findByRole('status')
  },
}
