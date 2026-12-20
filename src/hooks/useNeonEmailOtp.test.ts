import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useNeonEmailOtp } from './useNeonEmailOtp'
import * as api from '@/lib/api'

describe('useNeonEmailOtp', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('surfaces emailError and keeps otpSent false when emailSent is false without a demo code', async () => {
    vi.spyOn(api.authApi, 'sendVerificationOtp').mockResolvedValue({
      success: true,
      emailSent: false,
      emailError: 'SMTP timeout',
      message: 'Verification code generated',
    })

    const { result } = renderHook(() =>
      useNeonEmailOtp({ email: 'admin@school.edu.bd', purpose: 'registration' })
    )

    let ok = true
    await act(async () => {
      ok = await result.current.sendOtp()
    })

    expect(ok).toBe(false)
    expect(result.current.otpSent).toBe(false)
    expect(result.current.error).toBe('SMTP timeout')
  })

  it('sets otpSent and demoCodeHint when dev mode returns demoCode', async () => {
    vi.spyOn(api.authApi, 'sendVerificationOtp').mockResolvedValue({
      success: true,
      emailSent: false,
      message: 'Verification code generated',
      demoCode: '654321',
    })

    const { result } = renderHook(() =>
      useNeonEmailOtp({ email: 'admin@school.edu.bd', purpose: 'registration' })
    )

    let ok = false
    await act(async () => {
      ok = await result.current.sendOtp()
    })

    expect(ok).toBe(true)
    expect(result.current.otpSent).toBe(true)
    expect(result.current.demoCodeHint).toBe('654321')
    expect(result.current.error).toBe('')
  })

  it('sets otpSent when emailSent is true', async () => {
    vi.spyOn(api.authApi, 'sendVerificationOtp').mockResolvedValue({
      success: true,
      emailSent: true,
      message: 'Verification code sent to email',
    })

    const { result } = renderHook(() =>
      useNeonEmailOtp({ email: 'admin@school.edu.bd', purpose: 'registration' })
    )

    let ok = false
    await act(async () => {
      ok = await result.current.sendOtp()
    })

    expect(ok).toBe(true)
    expect(result.current.otpSent).toBe(true)
    expect(result.current.demoCodeHint).toBeNull()
    expect(result.current.error).toBe('')
  })
})
