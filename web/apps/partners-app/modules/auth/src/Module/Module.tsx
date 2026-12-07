import '@carnica/themes/styles/light-theme.pcss'
import { ThemeProvider } from '@carnica/ui-kit'
import { AuthForm } from '../components/AuthForm'
import * as styles from './Module.css'

export function Module() {
  return (
    <ThemeProvider className={styles.root}>
      <AuthForm />
    </ThemeProvider>
  )
}
