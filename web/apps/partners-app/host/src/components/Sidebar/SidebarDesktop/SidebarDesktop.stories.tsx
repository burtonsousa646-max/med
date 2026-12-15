import { Button, ThemeProvider } from '@carnica/ui-kit'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { sectionMetadata } from '../../../model/sections'
import { SidebarDesktop } from './SidebarDesktop'

const meta = {
  title: 'Partners App/Host/Sidebar/SidebarDesktop',
  component: SidebarDesktop,
  args: { items: sectionMetadata, active: 'dashboard' },
  parameters: {
    viewport: {
      options: {
        sidebarDesktop: {
          name: 'Десктоп',
          styles: { width: '1440px', height: '960px' },
        },
      },
    },
  },
  globals: { viewport: { value: 'sidebarDesktop', isRotated: false } },
  decorators: [
    (Story) => (
      <ThemeProvider>
        <Story />
      </ThemeProvider>
    ),
  ],
} satisfies Meta<typeof SidebarDesktop>
export default meta

type Story = StoryObj<typeof meta>
export const Sections: Story = { name: 'Разделы' }
export const Additional: Story = {
  name: 'Дополнительная секция',
  args: {
    additional: (
      <Button tagName="a" href="/market" view="tertiary">
        Витрина предложений
      </Button>
    ),
  },
}
export const EmptyMenu: Story = { name: 'Пустое меню', args: { items: [] } }
export const Collapsed: Story = {
  name: 'Свёрнуто',
  args: { collapsed: true },
}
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
