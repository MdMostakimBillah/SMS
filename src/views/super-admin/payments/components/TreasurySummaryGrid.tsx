import React from 'react'
import { CheckCircle2, Clock, TrendingUp, XCircle } from 'lucide-react'
import type { PaymentMethodType } from '@/lib/api'
import { GATEWAY_KEYS, GATEWAY_METAS, formatCurrencyBdt } from '@/lib/paymentGateways'

export interface TreasuryStats {
  totalRevenue: number
  pendingCount: number
  pendingAmount: number
  approvedCount: number
  rejectedCount: number
  byGateway: Record<PaymentMethodType, { count: number; amount: number }>
}

interface TreasurySummaryGridProps {
  isBn: boolean
  stats: TreasuryStats
  activeStatus: 'all' | 'pending' | 'approved' | 'rejected'
  onSelectStatus: (status: 'all' | 'pending' | 'approved' | 'rejected') => void
}

/**
 * Asymmetric 12-column treasury overview: revenue rail distribution + verification queue counts.
 */
export const TreasurySummaryGrid = React.memo(function TreasurySummaryGrid({
  isBn,
  stats,
  activeStatus,
  onSelectStatus,
}: TreasurySummaryGridProps) {
  const railSlices = GATEWAY_KEYS.map((key) => ({
    key,
    meta: GATEWAY_METAS[key],
    amount: stats.byGateway[key].amount,
    count: stats.byGateway[key].count,
    pct: stats.totalRevenue > 0 ? (stats.byGateway[key].amount / stats.totalRevenue) * 100 : 0,
  })).filter((item) => item.amount > 0)

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3.5">
      {/* Primary Settled Revenue & Rail Split (5 cols) */}
      <div className="md:col-span-2 lg:col-span-5 p-4 sm:p-5 rounded-xl bg-[var(--bg-primary)] border border-[var(--border)] shadow-xs flex flex-col justify-between gap-3.5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[0.75rem] font-medium text-[var(--text-secondary)] block">
              {isBn ? 'অনুমোদিত মোট আয় (BDT)' : 'Total Settled Revenue'}
            </span>
            <p className="text-[1.75rem] font-semibold tracking-[-0.02em] text-[var(--text-primary)] m-0 mt-1 tabular-nums leading-tight">
              {formatCurrencyBdt(stats.totalRevenue)}
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
            <TrendingUp size={18} />
          </div>
        </div>

        <div className="space-y-2.5 pt-2.5 border-t border-[var(--border)]/65">
          <div className="h-2 rounded-full bg-[var(--bg-secondary)] border border-[var(--border)]/40 overflow-hidden flex gap-px">
            {railSlices.length === 0 ? (
              <div className="w-full h-full bg-[var(--border)]/35" />
            ) : (
              railSlices.map((slice) => (
                <div
                  key={slice.key}
                  className="h-full transition-all"
                  style={{
                    width: `${Math.max(slice.pct, 4)}%`,
                    backgroundColor: slice.meta.color,
                  }}
                  title={`${slice.meta.name}: ${formatCurrencyBdt(slice.amount)}`}
                />
              ))
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[0.75rem] text-[var(--text-secondary)]">
            {railSlices.length === 0 ? (
              <>
                <span>
                  {isBn ? 'এখনও কোনো অনুমোদিত আয় নেই' : 'No settled volume across rails yet'}
                </span>
                <span className="tabular-nums text-[var(--text-primary)] font-medium">
                  {GATEWAY_KEYS.length} {isBn ? 'টি গেটওয়ে' : 'payment rails'}
                </span>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {railSlices.map((slice) => (
                  <span key={slice.key} className="inline-flex items-center gap-1.5 tabular-nums">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: slice.meta.color }}
                    />
                    <span className="text-[var(--text-primary)] font-medium">
                      {slice.meta.name}
                    </span>
                    <span className="text-[var(--text-secondary)]">{formatCurrencyBdt(slice.amount)}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Pending Verification Action Card (3 cols) */}
      <button
        type="button"
        onClick={() => onSelectStatus(activeStatus === 'pending' ? 'all' : 'pending')}
        aria-pressed={activeStatus === 'pending'}
        className={`md:col-span-2 lg:col-span-3 text-left p-4 sm:p-5 rounded-xl bg-[var(--bg-primary)] border transition-[border-color,box-shadow] cursor-pointer flex flex-col justify-between gap-3 shadow-xs ${
          activeStatus === 'pending'
            ? 'border-amber-500/70 ring-1 ring-amber-500/25'
            : 'border-[var(--border)] hover:border-amber-500/45'
        }`}
      >
        <div className="flex items-start justify-between gap-2 w-full">
          <div>
            <span className="text-[0.75rem] font-medium text-[var(--text-secondary)] block">
              {isBn ? 'যাচাই বাকি' : 'Pending Verification'}
            </span>
            <p className="text-[1.625rem] font-semibold tracking-[-0.02em] text-amber-600 dark:text-amber-400 m-0 mt-1 tabular-nums leading-tight">
              {stats.pendingCount}
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center shrink-0">
            <Clock size={18} />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[0.75rem] w-full pt-2.5 border-t border-[var(--border)]/65">
          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] tabular-nums">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
            {formatCurrencyBdt(stats.pendingAmount)} {isBn ? 'অপেক্ষমাণ' : 'in queue'}
          </span>
          <span className="text-amber-600 dark:text-amber-400 font-medium whitespace-nowrap">
            {activeStatus === 'pending'
              ? isBn ? 'ফিল্টার সরান' : 'Filtered'
              : isBn ? 'যাচাই করুন' : 'Review queue'}
          </span>
        </div>
      </button>

      {/* Approved Settlements (2 cols) */}
      <button
        type="button"
        onClick={() => onSelectStatus(activeStatus === 'approved' ? 'all' : 'approved')}
        aria-pressed={activeStatus === 'approved'}
        className={`lg:col-span-2 text-left p-4 sm:p-5 rounded-xl bg-[var(--bg-primary)] border transition-[border-color,box-shadow] cursor-pointer flex flex-col justify-between gap-3 shadow-xs ${
          activeStatus === 'approved'
            ? 'border-emerald-500/70 ring-1 ring-emerald-500/25'
            : 'border-[var(--border)] hover:border-emerald-500/45'
        }`}
      >
        <div className="flex items-start justify-between gap-2 w-full">
          <div>
            <span className="text-[0.75rem] font-medium text-[var(--text-secondary)] block">
              {isBn ? 'অনুমোদিত' : 'Approved'}
            </span>
            <p className="text-[1.625rem] font-semibold tracking-[-0.02em] text-emerald-600 dark:text-emerald-400 m-0 mt-1 tabular-nums leading-tight">
              {stats.approvedCount}
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
            <CheckCircle2 size={17} />
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 text-[0.75rem] w-full pt-2.5 border-t border-[var(--border)]/65">
          <span className="text-[var(--text-secondary)] truncate">
            {isBn ? 'সক্রিয় সাবস্ক্রিপশন' : 'Activated plans'}
          </span>
          {activeStatus === 'approved' && (
            <span className="text-emerald-600 dark:text-emerald-400 font-medium shrink-0">
              {isBn ? 'ফিল্টার্ড' : 'Filtered'}
            </span>
          )}
        </div>
      </button>

      {/* Rejected Submissions (2 cols) */}
      <button
        type="button"
        onClick={() => onSelectStatus(activeStatus === 'rejected' ? 'all' : 'rejected')}
        aria-pressed={activeStatus === 'rejected'}
        className={`lg:col-span-2 text-left p-4 sm:p-5 rounded-xl bg-[var(--bg-primary)] border transition-[border-color,box-shadow] cursor-pointer flex flex-col justify-between gap-3 shadow-xs ${
          activeStatus === 'rejected'
            ? 'border-red-500/70 ring-1 ring-red-500/25'
            : 'border-[var(--border)] hover:border-red-500/45'
        }`}
      >
        <div className="flex items-start justify-between gap-2 w-full">
          <div>
            <span className="text-[0.75rem] font-medium text-[var(--text-secondary)] block">
              {isBn ? 'বাতিল' : 'Rejected'}
            </span>
            <p className="text-[1.625rem] font-semibold tracking-[-0.02em] text-red-600 dark:text-red-400 m-0 mt-1 tabular-nums leading-tight">
              {stats.rejectedCount}
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 flex items-center justify-center shrink-0">
            <XCircle size={17} />
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 text-[0.75rem] w-full pt-2.5 border-t border-[var(--border)]/65">
          <span className="text-[var(--text-secondary)] truncate">
            {isBn ? 'প্রত্যাখ্যাত দাবি' : 'Declined claims'}
          </span>
          {activeStatus === 'rejected' && (
            <span className="text-red-600 dark:text-red-400 font-medium shrink-0">
              {isBn ? 'ফিল্টার্ড' : 'Filtered'}
            </span>
          )}
        </div>
      </button>
    </div>
  )
})
