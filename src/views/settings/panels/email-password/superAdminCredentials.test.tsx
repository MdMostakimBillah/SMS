import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ChangeEmailTab } from './ChangeEmailTab'
import { ChangePasswordTab } from './ChangePasswordTab'
import { authApi } from '@/lib/api'

vi.mock('@/lib/api', () => ({
  authApi: {
    checkEmail: vi.fn().mockResolvedValue({ available: true }),
    sendVerificationOtp: vi.fn().mockResolvedValue({ success: true, message: 'ok', demoCode: '123456' }),
    verifyOtp: vi.fn().mockResolvedValue({ success: true, verified: true, verificationToken: 'tok' }),
    getSuperAdmin: vi.fn().mockResolvedValue({ email: 'superadmin@edutech.bd', hasCustomPassword: true }),
    updateSuperAdmin: vi.fn().mockResolvedValue({ success: true, email: 'newadmin@edutech.bd' }),
    updateCredentials: vi.fn().mockResolvedValue({ success: true }),
  },
}))

/** Requests the code and drives the auto-fill path through /verify-otp. */
async function verifyEmailCode() {
  fireEvent.click(screen.getByRole('button', { name: /send code/i }))
  await waitFor(() => {
    expect(screen.getByText(/demo/i)).toBeInTheDocument()
  })
  fireEvent.click(screen.getByRole('button', { name: /auto fill/i }))
  await waitFor(() => {
    expect(screen.getByText(/email verified/i)).toBeInTheDocument()
  })
}

describe('Super Admin Email and Password change in Settings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('requires a verified code for the new address before the super admin email changes', async () => {
    const onEmailUpdated = vi.fn()

    render(
      <ChangeEmailTab
        isBn={false}
        currentEmail="superadmin@edutech.bd"
        onEmailUpdated={onEmailUpdated}
        isSuperAdmin={true}
      />
    )

    const emailInput = screen.getByPlaceholderText('new-email@example.com')
    fireEvent.change(emailInput, { target: { value: 'newadmin@edutech.bd' } })

    // No current-password shortcut anymore — the button stays disabled until verified
    expect(screen.queryByPlaceholderText('Enter current password to confirm')).not.toBeInTheDocument()
    const saveButton = screen.getByRole('button', { name: /Save New Email/i })
    expect(saveButton).toBeDisabled()

    await verifyEmailCode()

    expect(saveButton).not.toBeDisabled()
    fireEvent.click(saveButton)

    await waitFor(() => {
      expect(authApi.updateSuperAdmin).toHaveBeenCalledWith({
        email: 'newadmin@edutech.bd',
        emailVerified: true,
        verificationToken: 'tok',
      })
      expect(onEmailUpdated).toHaveBeenCalledWith('newadmin@edutech.bd')
      expect(screen.getByText(/Email updated successfully!/i)).toBeInTheDocument()
    })
  })

  it('requires an emailed code before the super admin password changes', async () => {
    render(
      <ChangePasswordTab
        isBn={false}
        currentEmail="superadmin@edutech.bd"
        isSuperAdmin={true}
      />
    )

    // The "enter previous password" path is gone
    expect(screen.queryByPlaceholderText('Enter previous password')).not.toBeInTheDocument()

    const saveButton = screen.getByRole('button', { name: /Verify Email & Change Password/i })
    expect(saveButton).toBeDisabled()

    await verifyEmailCode()

    fireEvent.change(screen.getByPlaceholderText('New password (min 8 characters)'), {
      target: { value: 'NewSuperSecret456!' },
    })
    fireEvent.change(screen.getByPlaceholderText('Re-enter new password'), {
      target: { value: 'NewSuperSecret456!' },
    })

    expect(saveButton).not.toBeDisabled()
    fireEvent.click(saveButton)

    await waitFor(() => {
      expect(authApi.updateSuperAdmin).toHaveBeenCalledWith({
        password: 'NewSuperSecret456!',
        emailVerified: true,
        verificationToken: 'tok',
      })
      expect(screen.getByText(/Password changed successfully!/i)).toBeInTheDocument()
    })
  })
})
