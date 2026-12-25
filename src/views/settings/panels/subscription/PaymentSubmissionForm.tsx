import React from 'react'
import { AlertTriangle, CheckCircle2, Send } from 'lucide-react'
import { PaymentMethodLogo } from '@/components/ui/PaymentMethodLogo'
import type { PaymentMethodType } from '@/store/institutionPaymentStore'
import { GATEWAY_METAS } from '@/lib/paymentGateways'

interface PaymentSubmissionFormProps {
  isBn: boolean
  selectedGateway: PaymentMethodType
  packageName: string
  selectedMonths: number
  isLifetime: boolean
  subtotal: number
  discountAmount: number
  payableAmount: number
  senderNumber: string
  trxId: string
  notes: string
  isSubmitting: boolean
  errorMsg: string | null
  successMsg: string | null
  onSenderNumberChange: (value: string) => void
  onTrxIdChange: (value: string) => void
  onNotesChange: (value: string) => void
  onSubmit: (e: React.FormEvent) => void
}

/**
 * Payment verification submission form with plan summary and TrxID capture.
 */
export const PaymentSubmissionForm = React.memo(function PaymentSubmissionForm({
  isBn,
  selectedGateway,
  packageName,
  selectedMonths,
  isLifetime,
  subtotal,
  discountAmount,
  payableAmount,
  senderNumber,
  trxId,
  notes,
  isSubmitting,
  errorMsg,
  successMsg,
  onSenderNumberChange,
  onTrxIdChange,
  onNotesChange,
  onSubmit,
}: PaymentSubmissionFormProps) {
  const currentGatewayMeta = GATEWAY_METAS[selectedGateway] || GATEWAY_METAS.bkash
  const isBank = selectedGateway === 'bank'

  return (
    <form
      onSubmit={onSubmit}
      className="p-5 sm:p-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] space-y-4 shadow-xs"
    >
      <div className="flex items-center justify-between flex-wrap gap-2 border-b border-[var(--border)] pb-3.5">
        <h4 className="text-[0.9375rem] font-semibold text-[var(--text-primary)] m-0 flex items-center gap-2.5">
          <PaymentMethodLogo method={selectedGateway} size={24} />
          <span>{isBn ? '৩. পেমেন্ট তথ্য ভেরিফিকেশনের জন্য জমা দিন' : '3. Submit Payment for Verification'}</span>
        </h4>
        <span
          className="px-2.5 py-0.5 rounded-full text-[0.6875rem] font-semibold"
          style={{
            background: currentGatewayMeta.bgLight,
            color: currentGatewayMeta.color,
          }}
        >
          {isBn ? currentGatewayMeta.nameBn : currentGatewayMeta.name}
        </span>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-[0.75rem] flex items-center gap-2">
          <AlertTriangle size={15} className="shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[0.75rem] flex items-center gap-2">
          <CheckCircle2 size={15} className="shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Summary Box */}
      <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] flex items-center justify-between flex-wrap gap-2">
        <div>
          <span className="text-[0.6875rem] text-[var(--text-muted)] block font-medium">
            {isBn ? 'নির্বাচিত প্যাকেজ ও মেয়াদ' : 'Selected Plan & Duration'}
          </span>
          <span className="text-[0.9375rem] font-semibold text-[var(--text-primary)]">
            {packageName} •{' '}
            {isLifetime
              ? isBn ? 'আজীবন (এককালীন)' : 'Lifetime (One-time)'
              : `${selectedMonths} ${isBn ? 'মাস' : 'month(s)'}`}
          </span>
        </div>

        <div className="text-right">
          <span className="text-[0.6875rem] text-[var(--text-muted)] block font-medium">
            {isBn ? 'পরিশোধযোগ্য সর্বমোট' : 'Total Payable'}
          </span>
          <div className="flex items-center gap-1.5 justify-end">
            {discountAmount > 0 && (
              <span className="text-[0.75rem] text-[var(--text-muted)] line-through tabular-nums">
                ৳{subtotal.toLocaleString()}
              </span>
            )}
            <span className="text-[1.25rem] font-semibold text-[var(--brand)] tabular-nums">
              ৳{payableAmount.toLocaleString()} BDT
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1.5">
            {isBank
              ? isBn ? 'প্রেরক ব্যাংক অ্যাকাউন্ট বা জমা প্রদানকারীর নাম' : 'Sender Bank Account or Depositor Name'
              : isBn ? `প্রেরক ${currentGatewayMeta.nameBn} নম্বর` : `Sender ${currentGatewayMeta.name} Number`}
            <span className="text-red-500 ml-0.5">*</span>
          </label>
          <input
            type="text"
            value={senderNumber}
            onChange={(e) => onSenderNumberChange(e.target.value)}
            placeholder={isBank ? 'Account No / Depositor Name' : '017xxxxxxxx'}
            className="w-full py-2.5 px-3.5 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-mono tabular-nums outline-none focus:border-[var(--brand)] transition-colors"
          />
        </div>

        <div>
          <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1.5">
            {isBn ? 'ট্রানজেকশন আইডি (TrxID) / স্লিপ রেফারেন্স' : 'Transaction ID (TrxID) / Slip Ref'}
            <span className="text-red-500 ml-0.5">*</span>
          </label>
          <input
            type="text"
            value={trxId}
            onChange={(e) => onTrxIdChange(e.target.value.toUpperCase())}
            placeholder="e.g. 9J28AB34XYZ"
            className="w-full py-2.5 px-3.5 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-mono uppercase font-semibold outline-none focus:border-[var(--brand)] transition-colors"
          />
        </div>
      </div>

      <div>
        <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1.5">
          {isBn ? 'মন্তব্য বা অতিরিক্ত তথ্য (ঐচ্ছিক)' : 'Note or Additional Reference (Optional)'}
        </label>
        <input
          type="text"
          value={notes}
          onChange={(e) => onNotesChange(e.target.value)}
          placeholder={isBn ? 'যেমন: বার্ষিক রিনিউয়াল বা বিশেষ নোট...' : 'e.g. Annual renewal or payment note...'}
          className="w-full py-2.5 px-3.5 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-[var(--brand)] transition-colors"
        />
      </div>

      <div className="pt-2 flex justify-end">
        <button
          type="submit"
          disabled={isSubmitting}
          className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[var(--brand)] text-white text-[0.8125rem] font-semibold transition-opacity shadow-sm cursor-pointer border-none disabled:opacity-50 hover:opacity-90"
        >
          <Send size={15} />
          {isSubmitting
            ? isBn ? 'জমা দেওয়া হচ্ছে...' : 'Submitting...'
            : isBn ? 'পেমেন্ট তথ্য ভেরিফিকেশনে জমা দিন' : 'Submit Payment for Verification'}
        </button>
      </div>
    </form>
  )
})
