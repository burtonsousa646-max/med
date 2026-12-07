import '@carnica/themes/styles/light-theme.pcss'
import { ThemeProvider } from '@carnica/ui-kit'
import { AuthForm } from '../components/AuthForm'

export function Module() {
  return (
    <ThemeProvider>
      <AuthForm />
    </ThemeProvider>
  )
}
