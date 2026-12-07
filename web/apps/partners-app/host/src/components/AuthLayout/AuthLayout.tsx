import { Flex } from '@carnica/layout'
import { Logo } from '@platform/shared-components'
import { Button, ThemeProvider } from '@carnica/ui-kit'
import { RemoteBoundary } from '../RemoteBoundary'
import * as styles from './AuthLayout.css'

const loadAuth = () => import('auth_module/Module')
export function AuthLayout() {
  return (
    <ThemeProvider>
      <Flex direction="column" className={styles.page}>
        <Flex tagName="main" direction="column" className={styles.panel}>
          <Flex tagName="header" align="center" justify="space-between" gap={16}>
            <Logo />
            <Button
              onClick={() => {
                window.location.assign('/')
              }}
              view="tertiary"
            >
              ← на главную
            </Button>
          </Flex>
          <Flex grow={1} basis={0} align="center" justify="center" className={styles.content}>
            <RemoteBoundary load={loadAuth} />
          </Flex>
        </Flex>
      </Flex>
    </ThemeProvider>
  )
}
