import { useState, useEffect, useCallback, useRef } from 'react'
import { authApi } from '@/lib/api'

export type NeonOtpPurpose = 'registration' | 'email_change' | 'password_change' | 'reset'

export interface UseNeonEmailOtpOptions {
  /** Target email address to send and verify OTP codes against. */
  email: string
  /** Verification purpose stored in Neon `neon_auth.verification`. */
  purpose: NeonOtpPurpose
  /** Language toggle for localized validation messages. */
  isBn?: boolean
  /** Only used for `reset` purpose to validate against configured super admin email. */
  isSuperAdmin?: boolean
}

/**
 * Shared React hook for backend-verified OTP flows backed by Neon `neon_auth.verification` and SMTP.
 */
export function useNeonEmailOtp({ email, purpose, isBn = false, isSuperAdmin = false }: UseNeonEmailOtpOptions) {
  const [otpSent, setOtpSent] = useState(false)
  const [enteredOtp, setEnteredOtpState] = useState('')
  const [sendingOtp, setSendingOtp] = useState(false)
  const [verifyingOtp, setVerifyingOtp] = useState(false)
  const [isVerified, setIsVerified] = useState(false)
  const [verificationToken, setVerificationToken] = useState('')
  const [resendTimer, setResendTimer] = useState(0)
  const [demoCodeHint, setDemoCodeHint] = useState<string | null>(null)
  const [error, setError] = useState('')
  const verifyingCodeRef = useRef('')

  useEffect(() => {
    if (resendTimer <= 0) return
    const id = setInterval(() => setResendTimer((t) => (t <= 1 ? 0 : t - 1)), 1000)
    return () => clearInterval(id)
  }, [resendTimer])

  const reset = useCallback(() => {
    verifyingCodeRef.current = ''
    setOtpSent(false)
    setEnteredOtpState('')
    setSendingOtp(false)
    setVerifyingOtp(false)
    setIsVerified(false)
    setVerificationToken('')
    setResendTimer(0)
    setDemoCodeHint(null)
    setError('')
  }, [])

  const setEnteredOtp = useCallback((value: string) => {
    setEnteredOtpState(value)
    setError('')
  }, [])

  const sendOtp = useCallback(async (overrideEmail?: string): Promise<boolean> => {
    const trimmed = (overrideEmail ?? email).trim().toLowerCase()
    if (!trimmed || !trimmed.includes('@')) {
      setError(isBn ? 'সঠিক ইমেইল ঠিকানা দিন' : 'Please enter a valid email address')
      return false
    }

    setSendingOtp(true)
    setError('')
    verifyingCodeRef.current = ''

    try {
      const res =
        purpose === 'reset'
          ? await authApi.sendResetOtp({ email: trimmed, isSuperAdmin })
          : await authApi.sendVerificationOtp({ email: trimmed, purpose })

      const demo = res.demoCode || res.code || null
      if (res.emailSent === false && !demo) {
        setOtpSent(false)
        setError(res.emailError || (isBn ? 'কোড পাঠানো সম্ভব হয়নি' : 'Failed to send verification code'))
        return false
      }

      setOtpSent(true)
      setIsVerified(false)
      setVerificationToken('')
      setEnteredOtpState('')
      setResendTimer(60)
      setDemoCodeHint(demo)
      return true
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : null
      setOtpSent(false)
      setError(msg || (isBn ? 'কোড পাঠানো সম্ভব হয়নি' : 'Failed to send verification code'))
      return false
    } finally {
      setSendingOtp(false)
    }
  }, [email, purpose, isBn, isSuperAdmin])

  useEffect(() => {
    const clean = enteredOtp.trim().toUpperCase()
    if (clean.length !== 6 || !otpSent || isVerified || verifyingCodeRef.current === clean) {
      return
    }

    const trimmedEmail = email.trim().toLowerCase()
    if (!trimmedEmail) return

    let cancelled = false
    verifyingCodeRef.current = clean
    setVerifyingOtp(true)

    authApi
      .verifyOtp({ email: trimmedEmail, code: clean, purpose })
      .then((res) => {
        if (cancelled) return
        if (res.verified && res.verificationToken) {
          setVerificationToken(res.verificationToken)
          setIsVerified(true)
          setError('')
        } else {
          setError(isBn ? 'যাচাইকরণ কোড ভুল' : 'Invalid verification code')
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const msg = err instanceof Error ? err.message : null
        setError(msg || (isBn ? 'যাচাইকরণ কোড ভুল' : 'Invalid verification code'))
      })
      .finally(() => {
        if (!cancelled) {
          setVerifyingOtp(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [enteredOtp, otpSent, isVerified, email, purpose, isBn])

  return {
    otpSent,
    enteredOtp,
    setEnteredOtp,
    sendingOtp,
    verifyingOtp,
    isVerified,
    verificationToken,
    resendTimer,
    demoCodeHint,
    error,
    setError,
    sendOtp,
    reset,
  }
}
