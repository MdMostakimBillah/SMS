import React, { useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Lock, Eye, EyeOff, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useUserAccountStore } from '@/store/userAccountStore'
import { authApi } from '@/lib/api'

interface Props {
  isBn: boolean
  accountId?: string
  onClose: () => void
}

export const EmployeeChangePasswordModal = React.memo(function EmployeeChangePasswordModal({
  isBn,
  accountId,
  onClose,
}: Props) {
  const { user, sessionSource } = useAuth()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showCurrent, setShowCurrent] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (!currentPassword.trim()) {
      setError(isBn ? 'বর্তমান বা ডিফল্ট পাসওয়ার্ড লিখুন' : 'Please enter your current or default password')
      return
    }
    if (newPassword.trim().length < 6) {
      setError(isBn ? 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে' : 'New password must be at least 6 characters')
      return
    }
    if (newPassword !== confirmPassword) {
      setError(isBn ? 'নতুন পাসওয়ার্ড মিলছে না' : 'Passwords do not match')
      return
    }

    setSaving(true)
    try {
      const store = useUserAccountStore.getState()
      const matchedAcc =
        (accountId ? store.accounts.find((a) => a.id === accountId) : undefined) ||
        store.accounts.find(
          (a) =>
            a.id === user?.id ||
            (user?.staffId && (a.staffId === user.staffId || a.studentId === user.staffId)) ||
            (user?.email && a.email && a.email.toLowerCase() === user.email.toLowerCase())
        )

      if (matchedAcc) {
        if (matchedAcc.password !== currentPassword) {
          setError(isBn ? 'বর্তমান পাসওয়ার্ড সঠিক নয়' : 'Current password is incorrect')
          setSaving(false)
          return
        }
        store.updatePassword(matchedAcc.id, newPassword, true)
      }

      if (sessionSource === 'server') {
        await authApi.updateCredentials({
          password: newPassword,
          currentPassword,
          emailVerified: false,
        }).catch((apiErr) => {
          if (!matchedAcc) throw apiErr
        })
      } else if (!matchedAcc) {
        setError(isBn ? 'অ্যাকাউন্ট খুঁজে পাওয়া যায়নি' : 'Employee account record not found')
        setSaving(false)
        return
      }

      setSuccess(true)
      setTimeout(() => {
        onClose()
      }, 1000)
    } catch (err: any) {
      setError(err?.message || (isBn ? 'পাসওয়ার্ড পরিবর্তন ব্যর্থ হয়েছে' : 'Failed to update password'))
    } finally {
      setSaving(false)
    }
  }

  const modalContent = (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[var(--surface)] border border-[var(--border)] rounded-[0.75rem] p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-[0.5rem] bg-[var(--brand)]/10 text-[var(--brand)] flex items-center justify-center">
              <Lock size={15} />
            </div>
            <h3 className="text-[0.9375rem] font-semibold text-[var(--text-primary)] m-0">
              {isBn ? 'পাসওয়ার্ড পরিবর্তন করুন' : 'Change Account Password'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
            className="p-1.5 rounded-[0.375rem] text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-transparent border-none cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1 block">
              {isBn ? 'বর্তমান / অ্যাডমিন ডিফল্ট পাসওয়ার্ড' : 'Current / Admin Default Password'}
            </label>
            <div className="relative">
              <input
                type={showCurrent ? 'text' : 'password'}
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => { setCurrentPassword(e.target.value); setError('') }}
                placeholder={isBn ? 'বর্তমান পাসওয়ার্ড' : 'Enter current password'}
                className="w-full h-9 px-3 pr-10 rounded-[0.5rem] border border-[var(--border)] bg-[var(--bg-secondary)] text-[0.8125rem] text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
                required
              />
              <button
                type="button"
                onClick={() => setShowCurrent((p) => !p)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] bg-transparent border-none cursor-pointer"
              >
                {showCurrent ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>

          <div>
            <label className="text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1 block">
              {isBn ? 'নতুন পাসওয়ার্ড' : 'New Password'}
            </label>
            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => { setNewPassword(e.target.value); setError('') }}
                placeholder={isBn ? 'কমপক্ষে ৬ অক্ষর' : 'Min 6 characters'}
                className="w-full h-9 px-3 pr-10 rounded-[0.5rem] border border-[var(--border)] bg-[var(--bg-secondary)] text-[0.8125rem] text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
                required
              />
              <button
                type="button"
                onClick={() => setShowNew((p) => !p)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] bg-transparent border-none cursor-pointer"
              >
                {showNew ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>

          <div>
            <label className="text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1 block">
              {isBn ? 'নতুন পাসওয়ার্ড নিশ্চিত করুন' : 'Confirm New Password'}
            </label>
            <input
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => { setConfirmPassword(e.target.value); setError('') }}
              placeholder={isBn ? 'পুনরায় লিখুন' : 'Re-enter new password'}
              className="w-full h-9 px-3 rounded-[0.5rem] border border-[var(--border)] bg-[var(--bg-secondary)] text-[0.8125rem] text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
              required
            />
          </div>

          {error && (
            <div className="px-3 py-2 rounded-[0.5rem] bg-red-500/10 border border-red-500/20 text-[0.75rem] text-[var(--red)] flex items-center gap-2">
              <AlertTriangle size={14} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="px-3 py-2 rounded-[0.5rem] bg-emerald-500/10 border border-emerald-500/20 text-[0.75rem] text-emerald-600 flex items-center gap-2">
              <CheckCircle2 size={14} className="shrink-0" />
              <span>{isBn ? 'পাসওয়ার্ড সফলভাবে পরিবর্তিত হয়েছে!' : 'Password updated successfully!'}</span>
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-9 rounded-[0.5rem] border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-medium cursor-pointer"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving || success}
              className="flex-1 h-9 rounded-[0.5rem] bg-[var(--brand)] text-white text-[0.8125rem] font-semibold border-none cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
            >
              {saving && <Loader2 size={14} className="animate-spin" />}
              <span>{isBn ? 'সংরক্ষণ করুন' : 'Update Password'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent
})
