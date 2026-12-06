import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { RemoteBoundary } from './RemoteBoundary'

describe('загрузка модуля', () => {
  it('позволяет повторить загрузку после ошибки', async () => {
    const user = userEvent.setup()
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('недоступен'))
      .mockResolvedValueOnce({
        default: () => <p>Раздел загружен</p>,
      })
    render(<RemoteBoundary load={load} />)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(await screen.findByText('Раздел загружен')).toBeInTheDocument()
  })
})
