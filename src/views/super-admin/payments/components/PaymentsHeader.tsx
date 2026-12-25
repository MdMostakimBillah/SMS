import React from 'react'
import { Building2, RefreshCw, Settings2, ShieldCheck } from 'lucide-react'

interface PaymentsHeaderProps {
  isBn: boolean
  activeRailCount: number
  totalRailCount: number
  isLoading: boolean
  onRefresh: () => void
  onOpenPackageModal: () => void
  onOpenGatewayModal: () => void
}

/**
 * Top page header for Super Admin Institution Subscription Payments & Gateways.
 */
export const PaymentsHeader = React.memo(function PaymentsHeader({
  isBn,
  activeRailCount,
  totalRailCount,
  isLoading,
  onRefresh,
  onOpenPackageModal,
  onOpenGatewayModal,
}: PaymentsHeaderProps) {
  return (
    <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
      <div className="flex items-start gap-3.5 min-w-0">
        <span className="w-10 h-10 rounded-xl bg-[var(--brand)]/12 text-[var(--brand)] border border-[var(--brand)]/25 flex items-center justify-center shrink-0 mt-0.5">
          <ShieldCheck size={20} />
        </span>
        <div className="space-y-1 min-w-0">
          <h1 className="text-[1.375rem] font-semibold tracking-[-0.02em] text-[var(--text-primary)] m-0 leading-snug">
            {isBn
              ? 'প্রতিষ্ঠানের সাবস্ক্রিপশন পেমেন্ট ও গেটওয়ে'
              : 'Institution Subscription Payments & Gateways'}
          </h1>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.8125rem] text-[var(--text-secondary)]">
            <p className="m-0">
              {isBn
                ? 'বাংলাদেশি MFS ও ব্যাংক পেমেন্ট যাচাই, আয় বিশ্লেষণ ও প্যাকেজ পরিচালনা।'
                : 'Verify Bangladeshi MFS & bank settlements and manage plans.'}
            </p>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.75rem] font-medium bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-primary)] tabular-nums shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              {activeRailCount}/{totalRailCount} {isBn ? 'গেটওয়ে সক্রিয়' : 'rails active'}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          title={isBn ? 'সার্ভার থেকে সিঙ্ক করুন' : 'Sync payments'}
          aria-label={isBn ? 'সার্ভার থেকে সিঙ্ক করুন' : 'Sync payments'}
          className="h-9 px-3 rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[0.8125rem] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 whitespace-nowrap"
        >
          <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
          <span>{isBn ? 'সিঙ্ক' : 'Sync'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenPackageModal}
          className="h-9 px-3.5 rounded-lg bg-indigo-500/12 hover:bg-indigo-500/20 border border-indigo-500/30 text-indigo-600 dark:text-indigo-400 text-[0.8125rem] font-medium inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
        >
          <Building2 size={15} />
          {isBn ? 'স্কুল প্যাকেজ আপডেট' : 'Update School Package'}
        </button>

        <button
          type="button"
          onClick={onOpenGatewayModal}
          className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white border-none text-[0.8125rem] font-medium inline-flex items-center gap-2 cursor-pointer shadow-xs transition-colors whitespace-nowrap"
        >
          <Settings2 size={15} />
          {isBn ? 'পেমেন্ট গেটওয়ে সেটআপ' : 'Setup Payment Gateways'}
        </button>
      </div>
    </div>
  )
})
