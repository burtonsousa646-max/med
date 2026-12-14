import { ThemeProvider } from '@carnica/ui-kit'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Logo } from './Logo'

const meta = {
  title: 'Shared Components/Logo',
  component: Logo,
  decorators: [
    (Story) => (
      <ThemeProvider>
        <Story />
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof Logo>

export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = { name: 'По умолчанию' }
export const Collapsed: Story = { name: 'Свёрнуто', args: { collapsed: true } }
