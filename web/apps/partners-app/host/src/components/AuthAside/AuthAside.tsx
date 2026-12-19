import { IconMapPinSmallOutline } from '@carnica/graphics'
import { Flex } from '@carnica/layout'
import { Text } from '@carnica/ui-kit'
import * as styles from './AuthAside.css'
import { Benefit } from './Benefit'
import { benefits } from './benefits'

const coverageMap = new URL('./coverage-map.svg', import.meta.url).href

export function AuthAside() {
  return (
    <Flex tagName="aside" direction="column" justify="center" className={styles.aside}>
      <Flex direction="column" className={styles.inner}>
        <Flex direction="column" className={styles.card}>
          <Flex align="center" gap={8} className={styles.cardHeader}>
            <IconMapPinSmallOutline size={20} />
            <Text variant="body-small" color="secondary">
              охват · кофейня «Зерно»
            </Text>
          </Flex>
          <img className={styles.map} src={coverageMap} alt="Пример охвата вокруг двух точек" />
          <Flex direction="column" gap={4} className={styles.cardFooter}>
            <Text variant="display-small">24 800</Text>
            <Text variant="body-small" color="secondary">
              подходящих людей в 1 км от двух точек
            </Text>
          </Flex>
        </Flex>
        <Flex tagName="ul" direction="column" gap={12} className={styles.benefits}>
          {benefits.map((benefit) => (
            <Benefit key={benefit} text={benefit} />
          ))}
        </Flex>
      </Flex>
    </Flex>
  )
}
