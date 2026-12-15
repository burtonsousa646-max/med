import { ThemeProvider } from '@carnica/ui-kit'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Benefit } from './Benefit'

const meta = {
  title: 'Partners App/Host/AuthAside/Benefit',
  component: Benefit,
  decorators: [
    (Story) => (
      <ThemeProvider>
        <ul>
          <Story />
        </ul>
      </ThemeProvider>
    ),
  ],
  args: { text: 'без пароля: код придёт на почту' },
} satisfies Meta<typeof Benefit>
export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = { name: 'По умолчанию' }
