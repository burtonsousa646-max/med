import { Flex } from '@carnica/layout'
import { LogoBeelineColor } from '@carnica/graphics'
import { Text } from '@carnica/ui-kit'

import type { LogoProps } from './Logo.types'

/** Отображает знак платформы и скрывает подпись в свёрнутом состоянии. */
export function Logo({ collapsed = false }: LogoProps) {
  return (
    <Flex
      align="center"
      gap={(!collapsed && 12) || undefined}
      role="img"
      aria-label="партнерская платформа билайна"
    >
      <LogoBeelineColor size={44} aria-hidden="true" />
      {!collapsed && (
        <Text size={16} lineHeight="18px" weight="regular">
          партнерская
          <br />
          платформа
        </Text>
      )}
    </Flex>
  )
}
