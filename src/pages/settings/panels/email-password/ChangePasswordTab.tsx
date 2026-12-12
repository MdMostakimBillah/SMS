import React, { useState, useEffect } from 'react'
import type { SessionSource, User } from '@/contexts/AuthContext'
import { useUserAccountStore } from '@/store/userAccountStore'
import {
  Lock,
  Eye,
  EyeOff,
  CheckCircle,
  AlertTriangle,
  Loader2,
  Send,
  Mail,
  RefreshCw,
} from 'lucide-react'
import { authApi } from '@/lib/api'
import { useNeonEmailOtp } from '@/hooks/useNeonEmailOtp'
import { OtpInput } from '@/components/shared/OtpInput'

interface Props {
  isBn: boolean
  currentEmail: string
  isSuperAdmin: boolean
  currentUser?: User | null
  sessionSource?: SessionSource
}

/**
 * Password change is gated on an emailed 6-digit code — there is no
 * "type your previous password instead" shortcut. Without the code the
 * backend refuses the rotation, so a stolen session can never silently
 * change the password without a mail reaching the account owner.
 */
export const ChangePasswordTab = React.memo(function ChangePasswordTab({
  isBn,
  currentEmail,
  isSuperAdmin,
  currentUser: user,
  sessionSource,
}: Props) {
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNewPw, setShowNewPw] = useState(false)
  const [showConfirmPw, setShowConfirmPw] = useState(false)

  // Submission state
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [savedMessage, setSavedMessage] = useState('')
  const [error, setError] = useState('')

  const {
    otpSent,
    enteredOtp,
    setEnteredOtp,
    sendingOtp,
    isVerified: isOtpVerified,
    verificationToken,
    resendTimer,
    demoCodeHint,
    error: otpError,
    sendOtp,
    reset: resetOtp,
  } = useNeonEmailOtp({
    email: currentEmail,
    purpose: 'password_change',
    isBn,
  })

  useEffect(() => {
    if (otpError) {
      setError(otpError)
    }
  }, [otpError])

  const getPasswordStrength = (pw: string): { level: number; label: string; color: string } => {
    if (!pw) return { level: 0, label: '', color: '' }
    let score = 0
    if (pw.length >= 6) score++
    if (pw.length >= 8) score++
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++
    if (/[0-9]/.test(pw)) score++
    if (/[^A-Za-z0-9]/.test(pw)) score++

    if (score <= 2) return { level: 1, label: isBn ? 'দুর্বল' : 'Weak', color: 'var(--red)' }
    if (score <= 3) return { level: 2, label: isBn ? 'মাঝারি' : 'Fair', color: 'var(--amber)' }
    if (score <= 4) return { level: 3, label: isBn ? 'ভালো' : 'Good', color: 'var(--brand)' }
    return { level: 4, label: isBn ? 'শক্তিশালী' : 'Strong', color: 'var(--green)' }
  }

  const strength = getPasswordStrength(newPassword)

  const handleSendOtp = async () => {
    if (!currentEmail || !currentEmail.includes('@')) {
      setError(isBn ? 'কোনো বৈধ ইমেইল পাওয়া যায়নি' : 'No valid email address associated with account')
      return
    }
    setError('')
    await sendOtp(currentEmail)
  }

  const handleSavePassword = async () => {
    if (!isOtpVerified || !verificationToken) {
      setError(
        isBn
          ? `অনুগ্রহ করে ${currentEmail}-এ পাঠানো ৬ সংখ্যার কোড দিয়ে ইমেইল যাচাই সম্পন্ন করুন`
          : `Please verify the 6-digit code sent to ${currentEmail} first`
      )
      return
    }
    if (!newPassword || newPassword.length < 8) {
      setError(isBn ? 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষর হতে হবে' : 'New password must be at least 8 characters')
      return
    }
    if (newPassword !== confirmPassword) {
      setError(isBn ? 'পাসওয়ার্ড মিলছে না' : 'Passwords do not match')
      return
    }

    setSaving(true)
    setError('')

    try {
      const payload = {
        password: newPassword,
        emailVerified: true,
        verificationToken,
      }

      const accountStore = useUserAccountStore.getState()
      const localAcc = user
        ? accountStore.accounts.find(
            (a) =>
              a.id === user.id ||
              (user.staffId && (a.staffId === user.staffId || a.studentId === user.staffId)) ||
              (user.studentId && a.studentId === user.studentId) ||
              (user.email && a.email && a.email.toLowerCase() === user.email.toLowerCase())
          )
        : undefined

      if (isSuperAdmin) {
        // Super admin credentials live only on the server.
        await authApi.updateSuperAdmin(payload)
        if (localAcc) accountStore.updatePassword(localAcc.id, newPassword, true)
      } else if (localAcc) {
        if (sessionSource === 'server') {
          // Server session: the API is authoritative and must accept the
          // verification token before the local mirror is updated.
          await authApi.updateCredentials(payload)
        }
        accountStore.updatePassword(localAcc.id, newPassword, true)
      } else {
        await authApi.updateCredentials(payload)
      }

      setSaved(true)
      setSavedMessage(
        isBn
          ? `পাসওয়ার্ড পরিবর্তন সফল! ${currentEmail}-এ একটি নিরাপত্তা বিজ্ঞপ্তি পাঠানো হয়েছে।`
          : `Password changed successfully! A security notice has been sent to ${currentEmail}.`
      )
      setNewPassword('')
      setConfirmPassword('')
      resetOtp()

      setTimeout(() => setSaved(false), 6000)
    } catch (err: any) {
      setError(err?.message || (isBn ? 'পাসওয়ার্ড পরিবর্তন ব্যর্থ হয়েছে' : 'Password change failed'))
    } finally {
      setSaving(false)
    }
  }

  const canSave =
    !saving && isOtpVerified && newPassword.length >= 8 && newPassword === confirmPassword

  return (
    <div className="space-y-4">
      {/* Email verification (mandatory) */}
      <div className="p-3.5 rounded-xl border border-[var(--brand)]/30 bg-[var(--brand)]/5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[0.75rem] font-semibold text-[var(--text-primary)] block">
              {isBn ? 'ইমেইল যাচাইকরণ (বাধ্যতামূলক)' : 'Email Verification (required)'}
            </span>
            <span className="text-[0.6875rem] text-[var(--text-muted)] flex items-center gap-1 mt-0.5">
              <Mail size={11} />
              {currentEmail || (isBn ? 'কোনো ইমেইল সেট নেই' : 'No email set')}
            </span>
          </div>
          {!isOtpVerified && (
            <button
              type="button"
              onClick={handleSendOtp}
              disabled={sendingOtp || (otpSent && resendTimer > 0) || !currentEmail}
              className="px-3.5 py-1.5 rounded-xl text-[0.6875rem] font-semibold text-white bg-[var(--brand)] hover:opacity-90 disabled:opacity-40 cursor-pointer flex items-center gap-1 border-none shrink-0"
            >
              {sendingOtp ? <Loader2 size={11} className="animate-spin" /> : <Send size={11} />}
              <span>
                {otpSent && resendTimer > 0
                  ? `${resendTimer}s`
                  : otpSent
                  ? isBn ? 'পুনরায় পাঠান' : 'Resend Code'
                  : isBn ? 'কোড পাঠান' : 'Send Code'}
              </span>
            </button>
          )}
        </div>

        {demoCodeHint && !isOtpVerified && (
          <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-[0.6875rem] flex items-center justify-between">
            <span>
              {isBn ? 'ডেমো কোড:' : 'Demo Code:'} <strong>{demoCodeHint}</strong>
            </span>
            <button
              type="button"
              onClick={() => setEnteredOtp(demoCodeHint)}
              className="px-2 py-0.5 rounded text-[0.625rem] font-semibold bg-amber-500/20 border-none cursor-pointer hover:bg-amber-500/30 text-amber-800 dark:text-amber-300"
            >
              {isBn ? 'স্বয়ংক্রিয় পূরণ' : 'Auto Fill'}
            </button>
          </div>
        )}

        {otpSent && !isOtpVerified && (
          <div className="space-y-2 pt-1">
            <OtpInput length={6} value={enteredOtp} onChange={setEnteredOtp} />
            <div className="flex items-center justify-between text-[0.6875rem] text-[var(--text-muted)] pt-1">
              <span>{isBn ? 'কোড পাননি?' : 'Did not receive code?'}</span>
              <button
                type="button"
                onClick={handleSendOtp}
                disabled={resendTimer > 0 || sendingOtp}
                className="text-[var(--brand)] hover:underline bg-transparent border-none cursor-pointer disabled:opacity-40 font-medium flex items-center gap-1"
              >
                <RefreshCw size={11} className={sendingOtp ? 'animate-spin' : ''} />
                {resendTimer > 0
                  ? `${isBn ? 'অপেক্ষা করুন' : 'Wait'} (${resendTimer}s)`
                  : isBn ? 'পুনরায় পাঠান' : 'Resend Code'}
              </button>
            </div>
          </div>
        )}

        {isOtpVerified && (
          <div className="p-2.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[0.6875rem] font-medium flex items-center gap-1.5">
            <CheckCircle size={14} className="shrink-0" />
            <span>
              {isBn ? 'ইমেইল যাচাই সম্পূর্ণ হয়েছে!' : 'Email verified — you can now set a new password.'}
            </span>
          </div>
        )}
      </div>

      {/* New Password */}
      <div>
        <label className="text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1.5 flex items-center gap-1.5">
          <Lock size={13} />
          <span>{isBn ? 'নতুন পাসওয়ার্ড' : 'New Password'}</span>
        </label>
        <div className="relative">
          <input
            type={showNewPw ? 'text' : 'password'}
            value={newPassword}
            onChange={(e) => { setNewPassword(e.target.value); setError('') }}
            placeholder={isBn ? 'নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)' : 'New password (min 8 characters)'}
            className="w-full h-10 px-3 pr-10 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[0.8125rem] text-[var(--text-primary)] outline-none focus:border-[var(--brand)] placeholder:text-[var(--text-muted)]"
          />
          <button
            type="button"
            onClick={() => setShowNewPw(!showNewPw)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] cursor-pointer bg-transparent border-none"
          >
            {showNewPw ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        </div>

        {/* Strength Indicator */}
        {newPassword && (
          <div className="mt-2">
            <div className="flex items-center gap-2 mb-1">
              <div className="flex-1 h-1 rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${strength.level * 25}%`, background: strength.color }}
                />
              </div>
              <span className="text-[0.625rem] font-medium" style={{ color: strength.color }}>
                {strength.label}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Confirm Password */}
      <div>
        <label className="text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1.5 flex items-center gap-1.5">
          <Lock size={13} />
          <span>{isBn ? 'নতুন পাসওয়ার্ড নিশ্চিত করুন' : 'Confirm New Password'}</span>
        </label>
        <div className="relative">
          <input
            type={showConfirmPw ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(e) => { setConfirmPassword(e.target.value); setError('') }}
            placeholder={isBn ? 'নতুন পাসওয়ার্ড আবার লিখুন' : 'Re-enter new password'}
            className={`w-full h-10 px-3 pr-10 rounded-xl border bg-[var(--bg-secondary)] text-[0.8125rem] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] ${
              confirmPassword && newPassword !== confirmPassword
                ? 'border-[var(--red)] focus:border-[var(--red)]'
                : 'border-[var(--border)] focus:border-[var(--brand)]'
            }`}
          />
          <button
            type="button"
            onClick={() => setShowConfirmPw(!showConfirmPw)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] cursor-pointer bg-transparent border-none"
          >
            {showConfirmPw ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        </div>
        {confirmPassword && newPassword !== confirmPassword && (
          <div className="text-[0.6875rem] text-[var(--red)] mt-1">
            {isBn ? 'পাসওয়ার্ড মিলছে না' : 'Passwords do not match'}
          </div>
        )}
      </div>

      {/* Notice */}
      <div className="p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] flex items-center gap-2 text-[0.6875rem] text-[var(--text-muted)]">
        <Mail size={13} className="text-[var(--brand)] shrink-0" />
        <span>
          {isBn
            ? `পাসওয়ার্ড পরিবর্তনের সময় ${currentEmail}-এ একটি নিরাপত্তা বিজ্ঞপ্তি ইমেইল পাঠানো হবে।`
            : `A security notice email will be sent to ${currentEmail} when the password changes.`}
        </span>
      </div>

      {/* Error display */}
      {error && (
        <div className="px-3 py-2.5 rounded-xl bg-red-500/8 border border-red-500/15 flex items-center gap-2">
          <AlertTriangle size={14} className="text-[var(--red)] shrink-0" />
          <div className="text-[0.75rem] text-[var(--red)]">{error}</div>
        </div>
      )}

      {/* Success display */}
      {saved && (
        <div className="px-3 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
          <CheckCircle size={14} className="shrink-0" />
          <div className="text-[0.75rem] font-medium">{savedMessage}</div>
        </div>
      )}

      {/* Save Button */}
      <button
        type="button"
        onClick={handleSavePassword}
        disabled={!canSave}
        className="w-full h-10 rounded-xl text-[0.8125rem] font-semibold border-none cursor-pointer flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed text-white transition-all shadow-sm"
        style={{ background: saved ? 'var(--green)' : 'var(--brand)' }}
      >
        {saving ? (
          <Loader2 size={14} className="animate-spin" />
        ) : saved ? (
          <><CheckCircle size={14} />{isBn ? 'সংরক্ষিত ও পাঠানো হয়েছে!' : 'Saved & Notified!'}</>
        ) : (
          <><CheckCircle size={14} />{isBn ? 'ইমেইল যাচাই করে পাসওয়ার্ড পরিবর্তন করুন' : 'Verify Email & Change Password'}</>
        )}
      </button>
    </div>
  )
})
