import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import type { ReactNode } from 'react'
import { AuthProvider, useAuth } from './AuthContext'
import * as api from '@/lib/api'

describe('AuthContext login error handling', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    vi.restoreAllMocks()
    vi.spyOn(api.authApi, 'me').mockRejectedValue(new api.ApiError('Not authenticated', 401))
  })

  it('does not increment login lockout attempts on 503 database/server unavailability', async () => {
    vi.spyOn(api.authApi, 'login').mockRejectedValue(
      new api.ApiError('Database is temporarily unavailable or waking up.', 503)
    )

    const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>
    const { result } = renderHook(() => useAuth(), { wrapper })

    for (let i = 0; i < 4; i++) {
      await act(async () => {
        await result.current.login('super@edutech.local', 'StrongPass123!').catch(() => {})
      })
    }

    expect(result.current.isLockedOut).toBe(false)
    expect(result.current.error).toBe('Database is temporarily unavailable or waking up.')
  })
})
