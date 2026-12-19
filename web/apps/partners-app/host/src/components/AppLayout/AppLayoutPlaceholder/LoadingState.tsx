import { Spinner, Text } from '@carnica/ui-kit'

export function LoadingState() {
  return (
    <>
      <Spinner aria-hidden="true" />
      <Text variant="body-medium">Загрузка…</Text>
    </>
  )
}
