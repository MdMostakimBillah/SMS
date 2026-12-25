import React from 'react'
import { XCircle } from 'lucide-react'
import type { InstitutionPayment } from '@/lib/api'
import { PortalModalShell } from '@/components/shared/PortalModalShell'
import { QUICK_REJECT_REASONS, formatCurrencyBdt } from '@/lib/paymentGateways'

interface RejectPaymentModalProps {
  payment: InstitutionPayment | null
  isBn: boolean
  selectedReason: string
  customReason: string
  onSelectReason: (reason: string) => void
  onCustomReasonChange: (value: string) => void
  onConfirm: (e: React.FormEvent) => void
  onClose: () => void
}

/**
 * Super Admin modal to reject a pending payment submission with an explanatory reason.
 */
export const RejectPaymentModal = React.memo(function RejectPaymentModal({
  payment,
  isBn,
  selectedReason,
  customReason,
  onSelectReason,
  onCustomReasonChange,
  onConfirm,
  onClose,
}: RejectPaymentModalProps) {
  return (
    <PortalModalShell
      open={Boolean(payment)}
      title={isBn ? 'পেমেন্ট ভেরিফিকেশন বাতিল' : 'Reject Payment Verification'}
      subtitle={payment?.schoolName}
      icon={<XCircle size={18} className="text-red-600 dark:text-red-400" />}
      iconBgClass="bg-red-500/10 border-red-500/20"
      accentColor="#dc2626"
      titleId="reject-payment-modal-title"
      onClose={onClose}
      closeLabel={isBn ? 'বন্ধ করুন' : 'Close dialog'}
      maxWidthClass="max-w-md"
    >
      {payment && (
        <form onSubmit={onConfirm} className="space-y-4">
          <div className="p-3 rounded-xl bg-[var(--bg-secondary)]/70 border border-[var(--border)] flex items-center justify-between gap-2 text-[0.75rem]">
            <div>
              <span className="text-[var(--text-muted)] block">TrxID</span>
              <span className="font-mono font-semibold text-[var(--brand)]">{payment.trxId}</span>
            </div>
            <div className="text-right">
              <span className="text-[var(--text-muted)] block">{isBn ? 'পরিমাণ' : 'Amount'}</span>
              <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                {formatCurrencyBdt(payment.amount)}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-2">
              {isBn ? 'বাতিলের কারণ নির্বাচন করুন' : 'Select Rejection Reason'}
            </label>
            <div className="space-y-1.5">
              {QUICK_REJECT_REASONS.map((reason) => {
                const value = isBn ? reason.bn : reason.en
                const isSelected = selectedReason === value
                return (
                  <button
                    key={reason.en}
                    type="button"
                    onClick={() => onSelectReason(value)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg border text-[0.8125rem] cursor-pointer transition-colors flex items-center gap-2.5 ${
                      isSelected
                        ? 'bg-red-500/12 border-red-500/50 text-red-600 dark:text-red-400 font-medium'
                        : 'bg-[var(--bg-secondary)]/55 border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                        isSelected ? 'border-red-500' : 'border-[var(--text-muted)]'
                      }`}
                    >
                      {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-red-500" />}
                    </span>
                    <span>{value}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1.5">
              {isBn ? 'বা কাস্টম কারণ লিখুন (ঐচ্ছিক)' : 'Or provide a custom explanation'}
            </label>
            <textarea
              rows={3}
              value={customReason}
              onChange={(e) => onCustomReasonChange(e.target.value)}
              placeholder={
                isBn
                  ? 'প্রতিষ্ঠানকে দেখানোর জন্য সুনির্দিষ্ট কারণ লিখুন...'
                  : 'Enter a specific note for the school admin...'
              }
              className="w-full min-h-[4.75rem] py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] leading-relaxed outline-none focus:border-red-500/70 focus:ring-1 focus:ring-red-500/20 resize-y transition-all"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-3.5 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-[var(--border)] bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[0.8125rem] font-medium cursor-pointer hover:bg-[var(--bg-secondary)] transition-colors"
            >
              {isBn ? 'বন্ধ করুন' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="h-9 px-5 rounded-lg bg-red-600 hover:bg-red-700 text-white border-none text-[0.8125rem] font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <XCircle size={15} />
              {isBn ? 'বাতিল নিশ্চিত করুন' : 'Confirm Rejection'}
            </button>
          </div>
        </form>
      )}
    </PortalModalShell>
  )
})
