import type { SessionErrorProps } from './SessionError.types'

export function SessionError({ onRetry }: SessionErrorProps) {
  return (
    <div role="alert">
      <p>Не удалось проверить сессию. Попробуйте ещё раз.</p>
      <button type="button" onClick={onRetry}>
        Повторить
      </button>
    </div>
  )
}
