import { Link } from '@tanstack/react-router'

export function EmptyState() {
  return (
    <main>
      <h1>Страница не найдена</h1>
      <Link to="/dashboard">В личный кабинет</Link>
    </main>
  )
}
