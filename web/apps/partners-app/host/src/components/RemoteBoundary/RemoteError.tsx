import type { RemoteErrorProps } from './RemoteBoundary.types'

export function RemoteError({ onRetry }: RemoteErrorProps) {
  return (
    <div role="alert">
      <p>Не удалось загрузить раздел.</p>
      <button type="button" onClick={onRetry}>
        Повторить
      </button>
    </div>
  )
}
