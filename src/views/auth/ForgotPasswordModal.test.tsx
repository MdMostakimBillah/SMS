import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ForgotPasswordModal } from './ForgotPasswordModal'
import * as api from '@/lib/api'

describe('ForgotPasswordModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(api.authApi, 'sendResetOtp').mockResolvedValue({
      success: true,
      message: 'Verification code generated',
      demoCode: '123456',
    })
    vi.spyOn(api.authApi, 'verifyOtp').mockResolvedValue({
      success: true,
      verified: true,
      verificationToken: 'verified-reset-token',
    })
    vi.spyOn(api.authApi, 'resetPassword').mockResolvedValue({ success: true })
  })

  it('does not render when isOpen is false', () => {
    render(<ForgotPasswordModal isOpen={false} onClose={vi.fn()} isBn={false} />)
    expect(screen.queryByText('Reset Password')).not.toBeInTheDocument()
  })

  it('renders modal and handles complete reset password flow with Neon OTP verification', async () => {
    const handleClose = vi.fn()
    render(<ForgotPasswordModal isOpen={true} onClose={handleClose} isBn={false} />)

    expect(screen.getByText('Reset Password')).toBeInTheDocument()

    // 1. Enter email
    const emailInput = screen.getByPlaceholderText('admin@institution.edu')
    fireEvent.change(emailInput, { target: { value: 'user@test.com' } })

    // 2. Click Send Code
    const sendCodeBtn = screen.getByRole('button', { name: /send code/i })
    fireEvent.click(sendCodeBtn)

    await waitFor(() => {
      expect(api.authApi.sendResetOtp).toHaveBeenCalledWith({
        email: 'user@test.com',
        isSuperAdmin: false,
      })
    })

    // In dev/demo mode when backend returns demoCode, demo code box appears
    await waitFor(() => {
      expect(screen.getByText(/demo code:/i)).toBeInTheDocument()
    })

    // Fill OTP -> triggers backend /verify-otp
    fireEvent.click(screen.getByRole('button', { name: /fill/i }))

    await waitFor(() => {
      expect(api.authApi.verifyOtp).toHaveBeenCalledWith({
        email: 'user@test.com',
        code: '123456',
        purpose: 'reset',
      })
      expect(screen.getByText('Email successfully verified')).toBeInTheDocument()
    })

    // 3. Enter new password
    const newPwInput = screen.getByPlaceholderText('At least 8 characters')
    const confirmPwInput = screen.getByPlaceholderText('Re-enter password')

    fireEvent.change(newPwInput, { target: { value: 'Secret12345!' } })
    fireEvent.change(confirmPwInput, { target: { value: 'Secret12345!' } })

    // 4. Submit reset
    const submitBtn = screen.getByRole('button', { name: /reset password & send email/i })
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(api.authApi.resetPassword).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'user@test.com',
          newPassword: 'Secret12345!',
          code: '123456',
          verificationToken: 'verified-reset-token',
          emailVerified: true,
        })
      )
    })

    // Success screen shown
    await waitFor(() => {
      expect(screen.getByText('Password Reset Successfully!')).toBeInTheDocument()
    })
  })
})
