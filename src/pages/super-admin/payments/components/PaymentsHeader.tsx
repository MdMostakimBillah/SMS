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
    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[1.375rem] font-semibold tracking-[-0.02em] text-[var(--text-primary)] m-0 flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[var(--brand)]/10 text-[var(--brand)] border border-[var(--brand)]/20 flex items-center justify-center shrink-0">
              <ShieldCheck size={17} />
            </span>
            {isBn
              ? 'প্রতিষ্ঠানের সাবস্ক্রিপশন পেমেন্ট ও গেটওয়ে'
              : 'Institution Subscription Payments & Gateways'}
          </h1>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.75rem] font-medium bg-[var(--bg-primary)] border border-[var(--border)] text-[var(--text-secondary)] tabular-nums">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            {activeRailCount}/{totalRailCount} {isBn ? 'গেটওয়ে সক্রিয়' : 'rails active'}
          </span>
        </div>
        <p className="text-[0.8125rem] text-[var(--text-muted)] m-0">
          {isBn
            ? 'বাংলাদেশি MFS ও ব্যাংক পেমেন্ট ভেরিফিকেশন, রেভিনিউ বিশ্লেষণ এবং প্রতিষ্ঠান প্যাকেজ পরিচালনা করুন।'
            : 'Verify Bangladeshi MFS and bank subscription settlements, monitor rail volume, and manage institution plans.'}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          title={isBn ? 'সার্ভার থেকে সিঙ্ক করুন' : 'Sync payments'}
          aria-label={isBn ? 'সার্ভার থেকে সিঙ্ক করুন' : 'Sync payments'}
          className="h-9 px-3 rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-secondary)] text-[0.8125rem] font-medium flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
        >
          <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
          <span className="hidden sm:inline">{isBn ? 'সিঙ্ক' : 'Sync'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenPackageModal}
          className="h-9 px-3.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/15 border border-indigo-500/25 text-indigo-600 dark:text-indigo-400 text-[0.8125rem] font-medium flex items-center gap-2 cursor-pointer transition-colors"
        >
          <Building2 size={15} />
          {isBn ? 'স্কুল প্যাকেজ আপডেট' : 'Update School Package'}
        </button>

        <button
          type="button"
          onClick={onOpenGatewayModal}
          className="h-9 px-4 rounded-lg bg-[var(--brand)] hover:opacity-95 text-white border-none text-[0.8125rem] font-medium flex items-center gap-2 cursor-pointer shadow-xs transition-all"
        >
          <Settings2 size={15} />
          {isBn ? 'পেমেন্ট গেটওয়ে সেটআপ' : 'Setup Payment Gateways'}
        </button>
      </div>
    </div>
  )
})
