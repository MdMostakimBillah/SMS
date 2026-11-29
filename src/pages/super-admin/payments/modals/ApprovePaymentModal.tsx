import React from 'react'
import { ArrowRight, CheckCircle2, ChevronDown } from 'lucide-react'
import type { InstitutionPayment, PaymentMethodType } from '@/lib/api'
import type { Institution, InstitutionPackage } from '@/store/superAdminStore'
import { PortalModalShell } from '@/components/shared/PortalModalShell'
import { PaymentMethodLogo } from '@/components/ui/PaymentMethodLogo'
import {
  DURATION_OPTIONS,
  GATEWAY_METAS,
  computeSubscriptionExpiry,
  formatCurrencyBdt,
} from '@/lib/paymentGateways'

interface ApprovePaymentModalProps {
  payment: InstitutionPayment | null
  isBn: boolean
  packages: InstitutionPackage[]
  matchedSchool?: Institution
  approvedPkgName: string
  approvedMonths: number
  onPkgNameChange: (name: string) => void
  onMonthsChange: (months: number) => void
  onConfirm: (e: React.FormEvent) => void
  onClose: () => void
}

/**
 * Super Admin modal to verify a pending settlement and extend school subscription expiry.
 */
export const ApprovePaymentModal = React.memo(function ApprovePaymentModal({
  payment,
  isBn,
  packages,
  matchedSchool,
  approvedPkgName,
  approvedMonths,
  onPkgNameChange,
  onMonthsChange,
  onConfirm,
  onClose,
}: ApprovePaymentModalProps) {
  const methodKey = (payment?.paymentMethod || 'bkash') as PaymentMethodType
  const meta = GATEWAY_METAS[methodKey] || GATEWAY_METAS.bkash
  const currentExpiry = matchedSchool?.expiresAt
    ? new Date(matchedSchool.expiresAt).toLocaleDateString()
    : isBn ? 'নির্ধারিত নেই' : 'Not set'
  const nextExpiryDate = computeSubscriptionExpiry(matchedSchool?.expiresAt, approvedMonths)

  return (
    <PortalModalShell
      open={Boolean(payment)}
      title={isBn ? 'পেমেন্ট অনুমোদন ও প্যাকেজ আপডেট' : 'Approve Payment & Update Package'}
      subtitle={payment?.schoolName}
      icon={<CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400" />}
      iconBgClass="bg-emerald-500/10 border-emerald-500/20"
      accentColor="#059669"
      titleId="approve-payment-modal-title"
      onClose={onClose}
      closeLabel={isBn ? 'বন্ধ করুন' : 'Close dialog'}
    >
      {payment && (
        <form onSubmit={onConfirm} className="space-y-4">
          {/* Voucher Reference Summary */}
          <div className="p-3.5 rounded-xl bg-[var(--bg-secondary)]/70 border border-[var(--border)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-12 h-8 rounded-lg bg-white border border-black/10 flex items-center justify-center px-1.5 py-1 overflow-hidden shrink-0">
                <PaymentMethodLogo method={methodKey} size={20} variant="raw" />
              </span>
              <div className="min-w-0">
                <div className="text-[0.8125rem] font-semibold text-[var(--text-primary)] truncate">
                  {meta.name} • <span className="font-mono text-[var(--brand)]">{payment.trxId}</span>
                </div>
                <div className="text-[0.75rem] text-[var(--text-muted)] font-mono tabular-nums">
                  {payment.senderNumber || payment.senderBkashNumber}
                </div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[0.9375rem] font-semibold text-[var(--text-primary)] tabular-nums">
                {formatCurrencyBdt(payment.amount)}
              </div>
              <div className="text-[0.6875rem] text-[var(--text-muted)]">
                {payment.months} {isBn ? 'মাস' : 'mo'}
              </div>
            </div>
          </div>

          {/* Plan Selection */}
          <div>
            <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1.5">
              {isBn ? 'সক্রিয় করার প্যাকেজ' : 'Package to Activate'}
            </label>
            <div className="relative">
              <select
                value={approvedPkgName}
                onChange={(e) => onPkgNameChange(e.target.value)}
                className="w-full h-10 pl-3 pr-9 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-medium appearance-none cursor-pointer outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all"
              >
                {packages.map((pkg) => (
                  <option key={pkg.id || pkg.name} value={pkg.name}>
                    {isBn ? pkg.nameBn : pkg.name} ({formatCurrencyBdt(pkg.price)}/mo)
                  </option>
                ))}
              </select>
              <ChevronDown
                size={15}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              />
            </div>
          </div>

          {/* Duration Input + Presets */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[0.75rem] font-medium text-[var(--text-secondary)]">
                {isBn ? 'মেয়াদ বৃদ্ধি (মাস)' : 'Duration to Extend (Months)'}
              </label>
              <div className="flex items-center gap-1">
                {DURATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.months}
                    type="button"
                    onClick={() => onMonthsChange(opt.months)}
                    className={`px-2 py-0.5 rounded-md text-[0.6875rem] font-medium border cursor-pointer tabular-nums transition-colors ${
                      approvedMonths === opt.months
                        ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                        : 'bg-[var(--bg-secondary)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.months}m
                  </button>
                ))}
              </div>
            </div>
            <input
              type="number"
              min={1}
              max={60}
              step={1}
              value={approvedMonths}
              onChange={(e) => onMonthsChange(Math.max(1, Number(e.target.value) || 1))}
              required
              className="w-full h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-semibold tabular-nums outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all"
            />
          </div>

          {/* Expiry Calculation Preview */}
          <div className="p-3.5 rounded-xl bg-emerald-500/8 border border-emerald-500/20 flex items-center justify-between gap-3 text-[0.75rem]">
            <div>
              <span className="text-[var(--text-muted)] block">
                {isBn ? 'বর্তমান মেয়াদ' : 'Current expiry'}
              </span>
              <span className="font-medium text-[var(--text-primary)] tabular-nums mt-0.5 block">
                {currentExpiry}
              </span>
            </div>
            <ArrowRight size={15} className="text-emerald-600/60 dark:text-emerald-400/60 shrink-0" />
            <div className="text-right">
              <span className="text-emerald-600 dark:text-emerald-400 block font-medium">
                {isBn ? 'অনুমোদনের পর নতুন মেয়াদ' : 'New active expiry'}
              </span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5 block">
                {nextExpiryDate.toLocaleDateString()}
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-3.5 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-[var(--border)] bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[0.8125rem] font-medium cursor-pointer hover:bg-[var(--bg-secondary)] transition-colors"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="h-9 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white border-none text-[0.8125rem] font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <CheckCircle2 size={15} />
              {isBn ? 'অনুমোদন ও অ্যাক্টিভ করুন' : 'Confirm & Activate Package'}
            </button>
          </div>
        </form>
      )}
    </PortalModalShell>
  )
})
