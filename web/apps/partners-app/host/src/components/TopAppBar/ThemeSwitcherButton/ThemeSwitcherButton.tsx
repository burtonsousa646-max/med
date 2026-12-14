import { AnimatedIcon, IconMoonOutline, IconSunOutline } from '@carnica/graphics'
import type { IconPropSize } from '@carnica/graphics/types'
import { useThemeContext } from '@carnica/ui-kit/modules'
import { MenuButton } from '@platform/shared-components'
import { useThemeSwitcherButton } from './useThemeSwitcherButton'

const themeIcons = [IconMoonOutline, IconSunOutline]

/** Иконка остаётся смонтированной, чтобы Carnica анимировала смену темы. */
function ThemeIcon({
  size,
  className,
  iconClassName,
  customColor,
}: {
  size?: IconPropSize | number
  className?: string
  iconClassName?: string
  customColor?: string
}) {
  const [theme] = useThemeContext()

  return (
    <AnimatedIcon
      size={size}
      className={className}
      iconClassName={iconClassName}
      customColor={customColor}
      icons={themeIcons}
      activeIndex={Number(theme === 'dark')}
    />
  )
}

/** Переключает тему приложения и сохраняет выбор пользователя. */
export function ThemeSwitcherButton() {
  const { isDark, handleThemeToggle } = useThemeSwitcherButton()

  return (
    <MenuButton
      size="m"
      view="secondary-on-tertiary"
      icon={ThemeIcon}
      aria-label={(isDark && 'Включить светлую тему') || 'Включить тёмную тему'}
      onClick={handleThemeToggle}
    />
  )
}
