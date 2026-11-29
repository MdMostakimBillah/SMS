import React from 'react'
import { Check, CheckCircle2, Clock, Copy, CreditCard, Eye, XCircle } from 'lucide-react'
import type { InstitutionPayment, PaymentMethodType } from '@/lib/api'
import { PaymentMethodLogo } from '@/components/ui/PaymentMethodLogo'
import { GATEWAY_METAS, formatCurrencyBdt } from '@/lib/paymentGateways'

interface PaymentsLedgerTableProps {
  isBn: boolean
  payments: InstitutionPayment[]
  totalPaymentsCount: number
  copiedId: string | null
  hasActiveFilters: boolean
  onResetFilters: () => void
  onCopy: (text: string, copyKey: string) => void
  onViewDetail: (payment: InstitutionPayment) => void
  onStartApprove: (payment: InstitutionPayment) => void
  onStartReject: (payment: InstitutionPayment) => void
}

/**
 * Transaction verification ledger table for Super Admin review & audit.
 */
export const PaymentsLedgerTable = React.memo(function PaymentsLedgerTable({
  isBn,
  payments,
  totalPaymentsCount,
  copiedId,
  hasActiveFilters,
  onResetFilters,
  onCopy,
  onViewDetail,
  onStartApprove,
  onStartReject,
}: PaymentsLedgerTableProps) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] shadow-xs overflow-hidden">
      {payments.length === 0 ? (
        <div className="py-12 px-6 text-center space-y-3">
          <div className="w-11 h-11 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] flex items-center justify-center mx-auto text-[var(--text-muted)]">
            <CreditCard size={20} />
          </div>
          <div className="space-y-1">
            <p className="text-[0.875rem] font-medium text-[var(--text-primary)] m-0">
              {isBn ? 'কোনো পেমেন্ট তথ্য পাওয়া যায়নি' : 'No matching payment records'}
            </p>
            <p className="text-[0.75rem] text-[var(--text-muted)] m-0">
              {hasActiveFilters
                ? isBn
                  ? 'ফিল্টার বা সার্চ শর্ত পরিবর্তন করে আবার চেষ্টা করুন।'
                  : 'Try clearing your status filter, gateway filter, or search query.'
                : isBn
                  ? 'প্রতিষ্ঠানগুলো পেমেন্ট সাবমিট করলে এখানে দেখা যাবে।'
                  : 'Submitted institution payment verifications will appear here.'}
            </p>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="h-8 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] hover:bg-[var(--bg-secondary)]/80 text-[var(--text-primary)] text-[0.75rem] font-medium cursor-pointer transition-colors"
            >
              {isBn ? 'ফিল্টার রিসেট করুন' : 'Reset filters'}
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[0.8125rem]">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]/70 text-[var(--text-secondary)] text-[0.75rem] font-medium">
                <th className="py-2.5 pl-3.5 pr-2">{isBn ? 'তারিখ' : 'Submitted'}</th>
                <th className="py-2.5 px-2">{isBn ? 'প্রতিষ্ঠান' : 'Institution'}</th>
                <th className="py-2.5 px-2">{isBn ? 'গেটওয়ে' : 'Method'}</th>
                <th className="py-2.5 px-2">{isBn ? 'প্যাকেজ ও মেয়াদ' : 'Plan & Term'}</th>
                <th className="py-2.5 px-2 text-right">{isBn ? 'পরিমাণ' : 'Amount'}</th>
                <th className="py-2.5 px-2">{isBn ? 'প্রেরক ও TrxID' : 'Sender & TrxID'}</th>
                <th className="py-2.5 px-2">{isBn ? 'স্ট্যাটাস' : 'Status'}</th>
                <th className="py-2.5 pl-2 pr-3.5 text-right">{isBn ? 'অ্যাকশন' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {payments.map((payment) => {
                const methodKey = (payment.paymentMethod || 'bkash') as PaymentMethodType
                const meta = GATEWAY_METAS[methodKey] || GATEWAY_METAS.bkash
                const senderNum = payment.senderNumber || payment.senderBkashNumber || '—'
                const trxCopyKey = `trx-${payment.id}`
                const senderCopyKey = `sender-${payment.id}`

                return (
                  <tr
                    key={payment.id}
                    className="hover:bg-[var(--bg-secondary)]/45 transition-colors group"
                  >
                    <td className="py-2.5 pl-3.5 pr-2 whitespace-nowrap text-[var(--text-muted)] tabular-nums">
                      <div className="text-[var(--text-secondary)] font-medium text-[0.75rem]">
                        {new Date(payment.submittedAt).toLocaleDateString()}
                      </div>
                      <div className="text-[0.6875rem] text-[var(--text-muted)]">
                        {new Date(payment.submittedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </td>

                    <td className="py-2.5 px-2 min-w-[8rem] max-w-[11.5rem]">
                      <div className="font-medium text-[var(--text-primary)] leading-snug truncate" title={payment.schoolName}>
                        {payment.schoolName}
                      </div>
                      <div className="text-[0.6875rem] text-[var(--text-secondary)] font-mono mt-0.5 tabular-nums truncate">
                        @{payment.schoolSlug}
                        {payment.eiin ? ` • ${payment.eiin}` : ''}
                      </div>
                    </td>

                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]/55">
                        <span className="w-7 h-5 rounded bg-white border border-black/10 flex items-center justify-center px-1 py-0.5 overflow-hidden shrink-0">
                          <PaymentMethodLogo method={methodKey} size={13} variant="raw" />
                        </span>
                        <span className="text-[0.75rem] font-medium text-[var(--text-primary)]">
                          {isBn ? meta.nameBn : meta.name}
                        </span>
                      </div>
                    </td>

                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[0.75rem] font-medium bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border)]">
                        {payment.packageName}
                      </span>
                      <div className="text-[0.6875rem] text-[var(--text-secondary)] tabular-nums mt-0.5 pl-0.5">
                        {payment.months} {isBn ? 'মাস' : payment.months === 1 ? 'month' : 'months'}
                      </div>
                    </td>

                    <td className="py-2.5 px-2 text-right whitespace-nowrap">
                      <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                        {formatCurrencyBdt(payment.amount)}
                      </span>
                    </td>

                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <span className="font-mono text-[0.75rem] font-semibold text-[var(--brand)] tabular-nums">
                          {payment.trxId}
                        </span>
                        <button
                          type="button"
                          onClick={() => onCopy(payment.trxId, trxCopyKey)}
                          aria-label={isBn ? 'TrxID কপি করুন' : 'Copy TrxID'}
                          title={isBn ? 'TrxID কপি করুন' : 'Copy TrxID'}
                          className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] border-none bg-transparent cursor-pointer"
                        >
                          {copiedId === trxCopyKey ? (
                            <Check size={12} className="text-emerald-500" />
                          ) : (
                            <Copy size={12} />
                          )}
                        </button>
                      </div>
                      <div className="flex items-center gap-1 text-[0.6875rem] text-[var(--text-secondary)] font-mono tabular-nums mt-0.5">
                        <span>{senderNum}</span>
                        {senderNum !== '—' && (
                          <button
                            type="button"
                            onClick={() => onCopy(senderNum, senderCopyKey)}
                            aria-label={isBn ? 'প্রেরক নম্বর কপি করুন' : 'Copy sender number'}
                            title={isBn ? 'প্রেরক নম্বর কপি করুন' : 'Copy sender number'}
                            className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] border-none bg-transparent cursor-pointer opacity-75 hover:opacity-100"
                          >
                            {copiedId === senderCopyKey ? (
                              <Check size={11} className="text-emerald-500" />
                            ) : (
                              <Copy size={11} />
                            )}
                          </button>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <StatusBadge payment={payment} isBn={isBn} />
                    </td>

                    <td className="py-2.5 pl-2 pr-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        {payment.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => onStartApprove(payment)}
                              title="Approve & extend subscription"
                              aria-label="Approve & extend subscription"
                              className="h-7 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white border-none text-[0.75rem] font-medium cursor-pointer inline-flex items-center gap-1 transition-colors"
                            >
                              <CheckCircle2 size={13} />
                              <span>{isBn ? 'অনুমোদন' : 'Approve'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onStartReject(payment)}
                              title="Reject with reason"
                              aria-label="Reject with reason"
                              className="h-7 w-7 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 border border-red-500/20 cursor-pointer inline-flex items-center justify-center transition-colors"
                            >
                              <XCircle size={14} />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => onViewDetail(payment)}
                          title="View Details"
                          aria-label="View Details"
                          className="h-7 w-7 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--bg-secondary)]/80 text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border)] cursor-pointer inline-flex items-center justify-center transition-colors"
                        >
                          <Eye size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {totalPaymentsCount > 0 && (
        <div className="px-4 py-2.5 border-t border-[var(--border)] bg-[var(--bg-secondary)]/40 flex items-center justify-between text-[0.75rem] text-[var(--text-muted)] tabular-nums">
          <span>
            {isBn
              ? `${totalPaymentsCount}টির মধ্যে ${payments.length}টি রেকর্ড দেখানো হচ্ছে`
              : `Showing ${payments.length} of ${totalPaymentsCount} records`}
          </span>
          <span>
            {isBn ? 'সর্বশেষ জমাকৃত লেনদেন উপরে' : 'Ordered newest first'}
          </span>
        </div>
      )}
    </div>
  )
})

function StatusBadge({ payment, isBn }: { payment: InstitutionPayment; isBn: boolean }) {
  if (payment.status === 'approved') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
        {isBn ? 'অনুমোদিত' : 'Approved'}
      </span>
    )
  }

  if (payment.status === 'rejected') {
    return (
      <div>
        <span
          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20"
          title={payment.rejectionReason}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
          {isBn ? 'বাতিল' : 'Rejected'}
        </span>
        {payment.rejectionReason && (
          <div
            className="text-[0.6875rem] text-red-500 mt-0.5 max-w-[8.5rem] truncate"
            title={payment.rejectionReason}
          >
            {payment.rejectionReason}
          </div>
        )}
      </div>
    )
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
      <Clock size={11} />
      {isBn ? 'যাচাই বাকি' : 'Pending'}
    </span>
  )
}
