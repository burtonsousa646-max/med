import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { useBreakpoint } from './useBreakpoint'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('отслеживает смену breakpoint и снимает подписку при размонтировании', () => {
  let matches = false
  let notify = () => {}
  const removeEventListener = vi.fn()

  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      media: query,
      get matches() {
        return matches
      },
      addEventListener: (_event: string, listener: () => void) => {
        notify = listener
      },
      removeEventListener,
    })),
  )

  const { result, unmount } = renderHook(() => useBreakpoint('(min-width: 1024px)'))

  expect(result.current).toBe(false)

  act(() => {
    matches = true
    notify()
  })
  expect(result.current).toBe(true)

  act(() => {
    matches = false
    notify()
  })
  expect(result.current).toBe(false)

  unmount()
  expect(removeEventListener).toHaveBeenCalledWith('change', notify)
})
