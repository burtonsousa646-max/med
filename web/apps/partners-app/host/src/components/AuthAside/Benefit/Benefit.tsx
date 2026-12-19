import { IconCheckRoundFilled } from '@carnica/graphics'
import { Flex } from '@carnica/layout'
import { Text } from '@carnica/ui-kit'
import type { BenefitProps } from './Benefit.types'

export function Benefit({ text }: BenefitProps) {
  return (
    <Flex tagName="li" align="center" gap={12}>
      <IconCheckRoundFilled size={24} aria-hidden="true" />
      <Text variant="body-medium">{text}</Text>
    </Flex>
  )
}
