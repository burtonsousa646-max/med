import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { useSessionActions } from './useSessionActions'

describe('переход после авторизации', () => {
  it('после проверки профиля открывает кабинет', async () => {
    const { promise, resolve } = Promise.withResolvers<undefined>()
    const checkSession = vi.fn(() => promise)
    const navigate = vi.fn().mockResolvedValue(undefined)
    const { result } = renderHook(() => useSessionActions(checkSession, navigate))
    const onAuthenticated = result.current.onAuthenticated()

    expect(checkSession).toHaveBeenCalledOnce()
    expect(navigate).not.toHaveBeenCalled()
    resolve(undefined)
    await onAuthenticated
    expect(navigate).toHaveBeenCalledOnce()
    expect(navigate).toHaveBeenCalledWith('/app')
  })
})
