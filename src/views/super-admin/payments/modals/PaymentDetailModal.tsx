import React from 'react'
import { Check, CheckCircle2, Copy, Eye, XCircle } from 'lucide-react'
import type { InstitutionPayment, PaymentMethodType } from '@/lib/api'
import { PortalModalShell } from '@/components/shared/PortalModalShell'
import { PaymentMethodLogo } from '@/components/ui/PaymentMethodLogo'
import { GATEWAY_METAS, formatCurrencyBdt } from '@/lib/paymentGateways'

interface PaymentDetailModalProps {
  payment: InstitutionPayment | null
  isBn: boolean
  copiedId: string | null
  onCopy: (text: string, copyKey: string) => void
  onApproveFromDetail: (payment: InstitutionPayment) => void
  onRejectFromDetail: (payment: InstitutionPayment) => void
  onClose: () => void
}

/**
 * Detailed payment voucher inspection dialog for Super Admin audit.
 */
export const PaymentDetailModal = React.memo(function PaymentDetailModal({
  payment,
  isBn,
  copiedId,
  onCopy,
  onApproveFromDetail,
  onRejectFromDetail,
  onClose,
}: PaymentDetailModalProps) {
  const methodKey = (payment?.paymentMethod || 'bkash') as PaymentMethodType
  const meta = GATEWAY_METAS[methodKey] || GATEWAY_METAS.bkash
  const senderNumber = payment?.senderNumber || payment?.senderBkashNumber || '—'

  return (
    <PortalModalShell
      open={Boolean(payment)}
      title={isBn ? 'পেমেন্ট রসিদ বিস্তারিত' : 'Payment Settlement Details'}
      subtitle={payment?.schoolName}
      icon={<Eye size={17} style={{ color: meta.color }} />}
      accentColor={meta.color}
      titleId="payment-detail-modal-title"
      onClose={onClose}
      closeLabel={isBn ? 'বন্ধ করুন' : 'Close dialog'}
    >
      {payment && (
        <div className="space-y-4">
          {/* Voucher Headline Card */}
          <div className="p-4 rounded-xl bg-[var(--bg-secondary)]/60 border border-[var(--border)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-14 h-9 rounded-xl bg-white border border-black/10 flex items-center justify-center px-2 py-1 overflow-hidden shrink-0">
                <PaymentMethodLogo method={methodKey} size={22} variant="raw" />
              </span>
              <div className="min-w-0">
                <div className="text-[0.9375rem] font-semibold text-[var(--text-primary)] truncate">
                  {isBn ? meta.nameBn : meta.name}
                </div>
                <div className="text-[0.75rem] text-[var(--text-muted)]">
                  @{payment.schoolSlug}
                  {payment.eiin ? ` • EIIN ${payment.eiin}` : ''}
                </div>
              </div>
            </div>

            <div className="text-right shrink-0">
              <div className="text-[1.25rem] font-semibold text-[var(--text-primary)] tabular-nums">
                {formatCurrencyBdt(payment.amount)}
              </div>
              <div className="text-[0.75rem] text-[var(--text-muted)]">
                {payment.packageName} • {payment.months} {isBn ? 'মাস' : 'mo'}
              </div>
            </div>
          </div>

          {/* Audit Rows */}
          <dl className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)]/30 text-[0.8125rem] m-0">
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <dt className="text-[var(--text-muted)]">TrxID / Reference</dt>
              <dd className="m-0 flex items-center gap-1.5 font-mono font-semibold text-[var(--brand)]">
                <span>{payment.trxId}</span>
                <button
                  type="button"
                  onClick={() => onCopy(payment.trxId, `detail-${payment.id}`)}
                  aria-label="Copy TrxID"
                  className="p-1 rounded hover:bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border-none bg-transparent cursor-pointer"
                >
                  {copiedId === `detail-${payment.id}` ? (
                    <Check size={13} className="text-emerald-500" />
                  ) : (
                    <Copy size={13} />
                  )}
                </button>
              </dd>
            </div>

            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <dt className="text-[var(--text-muted)]">
                {isBn ? 'প্রেরক নম্বর / হিসাব' : 'Sender Account'}
              </dt>
              <dd className="m-0 flex items-center gap-1.5 font-mono text-[var(--text-primary)] tabular-nums">
                <span>{senderNumber}</span>
                {senderNumber !== '—' && (
                  <button
                    type="button"
                    onClick={() => onCopy(senderNumber, `detail-sender-${payment.id}`)}
                    aria-label="Copy Sender Account"
                    className="p-1 rounded hover:bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border-none bg-transparent cursor-pointer"
                  >
                    {copiedId === `detail-sender-${payment.id}` ? (
                      <Check size={13} className="text-emerald-500" />
                    ) : (
                      <Copy size={13} />
                    )}
                  </button>
                )}
              </dd>
            </div>

            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <dt className="text-[var(--text-muted)]">{isBn ? 'স্ট্যাটাস' : 'Status'}</dt>
              <dd className="m-0">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.75rem] font-medium border capitalize ${
                    payment.status === 'approved'
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                      : payment.status === 'rejected'
                        ? 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20'
                        : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      payment.status === 'approved'
                        ? 'bg-emerald-500'
                        : payment.status === 'rejected'
                          ? 'bg-red-500'
                          : 'bg-amber-500'
                    }`}
                  />
                  {payment.status}
                </span>
              </dd>
            </div>

            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <dt className="text-[var(--text-muted)]">
                {isBn ? 'জমাদানের সময়' : 'Submitted At'}
              </dt>
              <dd className="m-0 text-[var(--text-secondary)] tabular-nums">
                {new Date(payment.submittedAt).toLocaleString()}
              </dd>
            </div>

            {payment.reviewedAt && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <dt className="text-[var(--text-muted)]">
                  {isBn ? 'পর্যালোচনার সময়' : 'Reviewed At'}
                </dt>
                <dd className="m-0 text-[var(--text-secondary)] tabular-nums">
                  {new Date(payment.reviewedAt).toLocaleString()}
                  {payment.reviewedBy ? ` (${payment.reviewedBy})` : ''}
                </dd>
              </div>
            )}

            {payment.notes && (
              <div className="px-4 py-3 space-y-1">
                <dt className="text-[var(--text-muted)]">{isBn ? 'নোট' : 'Note'}</dt>
                <dd className="m-0 text-[var(--text-primary)]">{payment.notes}</dd>
              </div>
            )}

            {payment.rejectionReason && (
              <div className="px-4 py-3 bg-red-500/5 space-y-1">
                <dt className="text-red-600 dark:text-red-400 font-medium">
                  {isBn ? 'বাতিলের কারণ' : 'Rejection Reason'}
                </dt>
                <dd className="m-0 text-red-600 dark:text-red-400">{payment.rejectionReason}</dd>
              </div>
            )}
          </dl>

          <div className="flex items-center justify-between gap-2 pt-3.5 border-t border-[var(--border)]">
            {payment.status === 'pending' ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onApproveFromDetail(payment)}
                  className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white border-none text-[0.8125rem] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 size={14} />
                  {isBn ? 'অনুমোদন করুন' : 'Approve'}
                </button>
                <button
                  type="button"
                  onClick={() => onRejectFromDetail(payment)}
                  className="h-9 px-3.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 border border-red-500/20 text-[0.8125rem] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <XCircle size={14} />
                  {isBn ? 'বাতিল' : 'Reject'}
                </button>
              </div>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-[var(--border)] bg-transparent text-[var(--text-secondary)] text-[0.8125rem] font-medium cursor-pointer hover:bg-[var(--bg-secondary)]"
            >
              {isBn ? 'বন্ধ করুন' : 'Close'}
            </button>
          </div>
        </div>
      )}
    </PortalModalShell>
  )
})
