import { IconBellOutline } from '@carnica/graphics'
import { ThemeProvider } from '@carnica/ui-kit'
import type { Meta, StoryObj } from '@storybook/react-vite'

import { MenuButton } from './MenuButton'

const meta = {
  title: 'Shared Components/MenuButton',
  component: MenuButton,
  args: { icon: IconBellOutline, 'aria-label': 'Уведомления' },
  decorators: [
    (Story) => (
      <ThemeProvider>
        <Story />
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof MenuButton>

export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = { name: 'По умолчанию' }
export const Dark: Story = {
  name: 'Тёмная тема',
  decorators: [
    (Story) => (
      <ThemeProvider initialTheme="dark">
        <Story />
      </ThemeProvider>
    ),
  ],
}
export const CustomColor: Story = {
  name: 'Другой фон при наведении',
  args: { hoverColor: 'var(--color-background-secondary)' },
}
export const Secondary: Story = {
  name: 'На вторичной поверхности',
  args: { view: 'secondary-on-secondary' },
}
