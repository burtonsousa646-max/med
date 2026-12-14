import { ThemeProvider } from '@carnica/ui-kit'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { ThemeSwitcherButton } from './ThemeSwitcherButton'

const meta = {
  title: 'Partners App/Host/TopAppBar/ThemeSwitcherButton',
  component: ThemeSwitcherButton,
  decorators: [
    (Story) => (
      <ThemeProvider>
        <Story />
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof ThemeSwitcherButton>

export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = { name: 'По умолчанию' }
