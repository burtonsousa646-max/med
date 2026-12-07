import { Flex } from '@carnica/layout'
import { LogoBeelineColor } from '@carnica/graphics'
import { Text } from '@carnica/ui-kit'

// Общая подпись платформы и знак из Carnica без зависимости от роутера SPA.
export function Logo() {
  return (
    <Flex align="center" gap={12} role="img" aria-label="партнерская платформа билайна">
      <LogoBeelineColor size={44} aria-hidden="true" />
      <Text size={16} lineHeight="18px" weight="regular">
        партнерская
        <br />
        платформа
      </Text>
    </Flex>
  )
}
