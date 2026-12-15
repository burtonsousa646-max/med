import { ThemeProvider } from '@carnica/ui-kit'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { LayoutStoryRouter } from '../../../test/fixtures/LayoutStoryRouter'
import { TopAppBar } from './TopAppBar'

const meta = {
  title: 'Partners App/Host/TopAppBar',
  component: TopAppBar,
  args: {
    sidebarCollapsed: false,
    onSidebarToggle: () => undefined,
    onSidebarMobileOpen: () => undefined,
    isShowSidebarMobile: false,
  },
  decorators: [
    (Story) => (
      <ThemeProvider>
        <Story />
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof TopAppBar>

export default meta
type Story = StoryObj<typeof meta>
export const Home: Story = {
  name: 'Главная',
  render: (args) => <LayoutStoryRouter root={() => <TopAppBar {...args} />} />,
}
export const CurrentSection: Story = {
  name: 'Текущий раздел',
  render: (args) => <LayoutStoryRouter root={() => <TopAppBar {...args} />} path="/stats" />,
}
export const Collapsed: Story = { ...Home, name: 'Свёрнуто', args: { sidebarCollapsed: true } }
