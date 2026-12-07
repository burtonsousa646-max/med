import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { queryClient } from '../../api'
import { useSessionActions } from './useSessionOperations'

describe('переход после авторизации', () => {
  it('после проверки профиля открывает кабинет', async () => {
    const profile = { userId: '018f4ca0-f068-7762-8a00-000000000002', canInvite: false }
    const query = vi.spyOn(queryClient, 'query').mockResolvedValueOnce(profile)
    const navigate = vi.fn().mockResolvedValue(undefined)
    const { result } = renderHook(() => useSessionActions(navigate))

    try {
      await result.current.onAuthenticated()

      expect(navigate).toHaveBeenCalledOnce()
      expect(navigate).toHaveBeenCalledWith('/app/dashboard')
    } finally {
      query.mockRestore()
    }
  })
})
