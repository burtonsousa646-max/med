import { ThemeProvider } from '@carnica/ui-kit'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { LayoutStoryRouter } from '../../../test/fixtures/LayoutStoryRouter'
import { Workplace } from './Workplace'

const meta = {
  title: 'Partners App/Host/Workplace',
  component: Workplace,
  decorators: [
    (Story) => (
      <ThemeProvider>
        <Story />
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof Workplace>

export default meta
type Story = StoryObj<typeof meta>
export const Empty: Story = {
  name: 'Пустое состояние',
  render: () => <LayoutStoryRouter root={Workplace} />,
}
export const Denied: Story = {
  name: 'Нет доступа',
  render: () => <LayoutStoryRouter root={Workplace} path="/stats" />,
}
