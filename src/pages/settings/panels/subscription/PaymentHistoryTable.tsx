import React from 'react'
import { Calendar, CheckCircle2, Clock, CreditCard, XCircle } from 'lucide-react'
import { PaymentMethodLogo } from '@/components/ui/PaymentMethodLogo'
import type { InstitutionPayment, PaymentMethodType } from '@/store/institutionPaymentStore'
import { GATEWAY_METAS } from '@/lib/paymentGateways'

interface PaymentHistoryTableProps {
  isBn: boolean
  payments: InstitutionPayment[]
}

/**
 * Displays the institution's submitted payment verifications and approval statuses.
 */
export const PaymentHistoryTable = React.memo(function PaymentHistoryTable({
  isBn,
  payments,
}: PaymentHistoryTableProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-[0.9375rem] font-semibold text-[var(--text-primary)] m-0 flex items-center gap-2">
          <Calendar size={17} className="text-[var(--brand)]" />
          {isBn ? 'পেমেন্ট হিস্ট্রি ও স্ট্যাটাস' : 'Payment History & Verification Status'}
        </h4>
        <span className="text-[0.75rem] text-[var(--text-muted)] tabular-nums">
          {payments.length} {isBn ? 'টি রেকর্ড' : 'records'}
        </span>
      </div>

      {payments.length === 0 ? (
        <div className="p-8 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] text-center text-[var(--text-muted)]">
          <CreditCard size={32} className="mx-auto mb-2 opacity-40" />
          <p className="text-[0.8125rem] m-0">
            {isBn ? 'এখনও কোনো পেমেন্ট রেকর্ড নেই।' : 'No payment records found yet.'}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-xs">
          <table className="w-full text-left border-collapse text-[0.8125rem]">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-muted)] text-[0.75rem] font-medium">
                <th className="py-3 px-3.5">{isBn ? 'তারিখ' : 'Date'}</th>
                <th className="py-3 px-3.5">{isBn ? 'মেথড' : 'Method'}</th>
                <th className="py-3 px-3.5">{isBn ? 'প্যাকেজ ও মেয়াদ' : 'Package & Period'}</th>
                <th className="py-3 px-3.5">{isBn ? 'পরিমাণ' : 'Amount'}</th>
                <th className="py-3 px-3.5">{isBn ? 'TrxID' : 'TrxID'}</th>
                <th className="py-3 px-3.5">{isBn ? 'প্রেরক' : 'Sender'}</th>
                <th className="py-3 px-3.5">{isBn ? 'স্ট্যাটাস' : 'Status'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {payments.map((p) => {
                const methodKey = (p.paymentMethod || 'bkash') as PaymentMethodType
                const meta = GATEWAY_METAS[methodKey] || GATEWAY_METAS.bkash

                const statusBadge =
                  p.status === 'approved' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                      <CheckCircle2 size={12} />
                      {isBn ? 'অনুমোদিত' : 'Approved'}
                    </span>
                  ) : p.status === 'rejected' ? (
                    <span
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium bg-red-500/10 text-red-500 border border-red-500/20 cursor-help"
                      title={p.rejectionReason}
                    >
                      <XCircle size={12} />
                      {isBn ? 'বাতিল' : 'Rejected'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                      <Clock size={12} />
                      {isBn ? 'যাচাই প্রক্রিয়াধীন' : 'Pending'}
                    </span>
                  )

                return (
                  <tr key={p.id} className="hover:bg-[var(--bg-secondary)] transition-colors">
                    <td className="py-3 px-3.5 text-[var(--text-muted)] whitespace-nowrap tabular-nums">
                      {new Date(p.submittedAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <PaymentMethodLogo method={methodKey} size={20} />
                        <span
                          className="inline-flex items-center px-2 py-0.5 rounded-md text-[0.6875rem] font-semibold"
                          style={{
                            background: meta.bgLight,
                            color: meta.color,
                          }}
                        >
                          {isBn ? meta.nameBn : meta.name}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3.5 font-medium text-[var(--text-primary)]">
                      {p.packageName} (
                      {p.months > 0 ? `${p.months} ${isBn ? 'মাস' : 'mo'}` : isBn ? 'আজীবন' : 'Lifetime'})
                    </td>
                    <td className="py-3 px-3.5 font-semibold text-[var(--text-primary)] whitespace-nowrap tabular-nums">
                      ৳{p.amount.toLocaleString()}
                    </td>
                    <td className="py-3 px-3.5 font-mono font-semibold text-[var(--brand)] whitespace-nowrap">
                      {p.trxId}
                    </td>
                    <td className="py-3 px-3.5 font-mono text-[var(--text-secondary)] whitespace-nowrap tabular-nums">
                      {p.senderNumber || p.senderBkashNumber}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      {statusBadge}
                      {p.rejectionReason && (
                        <div className="text-[0.6875rem] text-red-500 mt-0.5 max-w-[12rem] truncate">
                          {p.rejectionReason}
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
})
