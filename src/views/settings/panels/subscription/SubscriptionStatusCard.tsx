import React from 'react'
import { Building2 } from 'lucide-react'

interface SubscriptionStatusCardProps {
  isBn: boolean
  schoolName: string
  packageName: string
  eiin?: string
  expiresAtDate: Date | null
  isExpired: boolean
  daysLeft: number | null
  currentRate: number
  isLifetime: boolean
}

/**
 * Displays the institution's active subscription plan, expiry countdown, and current rate.
 */
export const SubscriptionStatusCard = React.memo(function SubscriptionStatusCard({
  isBn,
  schoolName,
  packageName,
  eiin,
  expiresAtDate,
  isExpired,
  daysLeft,
  currentRate,
  isLifetime,
}: SubscriptionStatusCardProps) {
  return (
    <div className="p-4 sm:p-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
      <div className="flex items-start gap-3.5 min-w-0">
        <div className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 bg-[var(--brand-light)] text-[var(--brand)] border border-[var(--border)] shadow-xs">
          <Building2 size={24} />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-[1.0625rem] font-semibold text-[var(--text-primary)] m-0 tracking-tight truncate">
              {schoolName}
            </h3>
            <span className="px-2.5 py-0.5 rounded-full text-[0.6875rem] font-semibold bg-[var(--brand-light)] text-[var(--brand)] border border-[var(--border)]">
              {packageName}
            </span>
            {isExpired ? (
              <span className="px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium bg-red-500/10 text-red-500 border border-red-500/20">
                {isBn ? 'মেয়াদোত্তীর্ণ' : 'Expired'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {isBn ? 'সক্রিয়' : 'Active'}
              </span>
            )}
          </div>
          <p className="text-[0.75rem] text-[var(--text-muted)] mt-1.5 mb-0 flex items-center gap-2.5 flex-wrap">
            <span>
              EIIN: <strong className="font-mono text-[var(--text-primary)]">{eiin || 'N/A'}</strong>
            </span>
            <span className="text-[var(--border)]">•</span>
            <span>
              {isBn ? 'মেয়াদ শেষ:' : 'Expires:'}{' '}
              <strong className="text-[var(--text-primary)] tabular-nums">
                {isLifetime
                  ? isBn ? 'আজীবন' : 'Lifetime'
                  : expiresAtDate
                  ? expiresAtDate.toLocaleDateString()
                  : isBn ? 'নির্দিষ্ট নয়' : 'Not set'}
              </strong>
            </span>
            {!isLifetime && daysLeft !== null && !isExpired && (
              <span className="px-2 py-0.5 rounded-md bg-[var(--brand-light)] text-[var(--brand)] text-[0.6875rem] font-semibold tabular-nums">
                {daysLeft} {isBn ? 'দিন বাকি' : 'days left'}
              </span>
            )}
          </p>
        </div>
      </div>

      <div className="sm:text-right shrink-0">
        <div className="text-[0.6875rem] text-[var(--text-muted)] font-medium">
          {isBn ? 'বর্তমান প্যাকেজ রেট' : 'Current Rate'}
        </div>
        <div className="text-[1.375rem] font-semibold text-[var(--text-primary)] tracking-tight tabular-nums">
          ৳{currentRate.toLocaleString()}
          <span className="text-[0.75rem] font-normal text-[var(--text-muted)] ml-1">
            / {isLifetime ? (isBn ? 'এককালীন' : 'lifetime') : (isBn ? 'মাস' : 'mo')}
          </span>
        </div>
      </div>
    </div>
  )
})
