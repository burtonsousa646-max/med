import { useThemeContext } from '@carnica/ui-kit/modules'

/** Меняет общую тему Carnica и сохраняет её между посещениями. */
export function useThemeSwitcherButton() {
  const [theme, setTheme] = useThemeContext()

  function handleThemeToggle() {
    const nextTheme = (theme === 'dark' && 'light') || 'dark'
    setTheme(nextTheme)

    try {
      localStorage.setItem('partners-app-theme', nextTheme)
    } catch {
      // Тема продолжает работать в текущей вкладке, если хранилище недоступно.
    }
  }

  return { isDark: theme === 'dark', handleThemeToggle }
}
