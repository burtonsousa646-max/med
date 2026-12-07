import { IconArrowsLeft } from '@carnica/graphics'
import { Flex } from '@carnica/layout'
import { Logo } from '@platform/shared-components'
import { Button, ThemeProvider } from '@carnica/ui-kit'
import { RemoteBoundary } from '../RemoteBoundary'
import * as styles from './AuthLayout.css'
import { AuthAside } from '../AuthAside'

const loadAuth = () => import('auth_module/Module')
export function AuthLayout() {
  return (
    <ThemeProvider>
      <Flex gap={16} className={styles.page}>
        <Flex tagName="main" direction="column" className={styles.panel}>
          <Flex tagName="header" align="center" justify="space-between" gap={16}>
            <Logo />
            <Button
              onClick={() => {
                window.location.assign('/')
              }}
              mode="inline"
              view="primary"
              iconLeft={IconArrowsLeft}
            >
              на главную
            </Button>
          </Flex>
          <Flex grow={1} basis={0} align="center" justify="center" className={styles.content}>
            <RemoteBoundary load={loadAuth} />
          </Flex>
        </Flex>
        <AuthAside />
      </Flex>
    </ThemeProvider>
  )
}
