import React from 'react'
import { CheckCircle2, Clock, HardDrive, Laptop } from 'lucide-react'

interface RequestsSummaryBarProps {
  isBn: boolean
  pendingCount: number
  awaitingPullCount: number
  completedCount: number
  totalFreedBytes: number
  activeFilter: string
  onSelectFilter: (filter: string) => void
}

export function formatStorageBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '0 B'
  const k = 1024
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(k)))
  return `${parseFloat((bytes / Math.pow(k, idx)).toFixed(1))} ${units[idx]}`
}

/**
 * 4-card summary strip for Super Admin storage switch requests and cloud space freed.
 */
export const RequestsSummaryBar = React.memo(function RequestsSummaryBar({
  isBn,
  pendingCount,
  awaitingPullCount,
  completedCount,
  totalFreedBytes,
  activeFilter,
  onSelectFilter,
}: RequestsSummaryBarProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
      <button
        type="button"
        onClick={() => onSelectFilter(activeFilter === 'pending' ? 'all' : 'pending')}
        className={`text-left p-4 rounded-xl bg-[var(--bg-primary)] border transition-all cursor-pointer flex items-center justify-between gap-3 ${
          activeFilter === 'pending'
            ? 'border-amber-500/60 ring-1 ring-amber-500/25'
            : 'border-[var(--border)] hover:border-amber-500/40'
        }`}
      >
        <div>
          <span className="text-[0.75rem] font-medium text-[var(--text-muted)] block">
            {isBn ? 'অপেক্ষমাণ অনুমোদন' : 'Pending Approvals'}
          </span>
          <span className="text-[1.5rem] font-semibold text-amber-600 dark:text-amber-400 tabular-nums mt-1 block leading-tight">
            {pendingCount}
          </span>
        </div>
        <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
          <Clock size={18} />
        </div>
      </button>

      <button
        type="button"
        onClick={() =>
          onSelectFilter(
            activeFilter === 'approved_awaiting_local_pull' ? 'all' : 'approved_awaiting_local_pull'
          )
        }
        className={`text-left p-4 rounded-xl bg-[var(--bg-primary)] border transition-all cursor-pointer flex items-center justify-between gap-3 ${
          activeFilter === 'approved_awaiting_local_pull'
            ? 'border-blue-500/60 ring-1 ring-blue-500/25'
            : 'border-[var(--border)] hover:border-blue-500/40'
        }`}
      >
        <div>
          <span className="text-[0.75rem] font-medium text-[var(--text-muted)] block">
            {isBn ? 'লোকাল পিসি ডাউনলোড বাকি' : 'Awaiting PC Transfer'}
          </span>
          <span className="text-[1.5rem] font-semibold text-blue-600 dark:text-blue-400 tabular-nums mt-1 block leading-tight">
            {awaitingPullCount}
          </span>
        </div>
        <div className="w-9 h-9 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
          <Laptop size={18} />
        </div>
      </button>

      <button
        type="button"
        onClick={() => onSelectFilter(activeFilter === 'completed' ? 'all' : 'completed')}
        className={`text-left p-4 rounded-xl bg-[var(--bg-primary)] border transition-all cursor-pointer flex items-center justify-between gap-3 ${
          activeFilter === 'completed'
            ? 'border-emerald-500/60 ring-1 ring-emerald-500/25'
            : 'border-[var(--border)] hover:border-emerald-500/40'
        }`}
      >
        <div>
          <span className="text-[0.75rem] font-medium text-[var(--text-muted)] block">
            {isBn ? 'সম্পন্ন মাইগ্রেশন' : 'Completed Switches'}
          </span>
          <span className="text-[1.5rem] font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1 block leading-tight">
            {completedCount}
          </span>
        </div>
        <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
          <CheckCircle2 size={18} />
        </div>
      </button>

      <div className="p-4 rounded-xl bg-[var(--bg-primary)] border border-[var(--border)] flex items-center justify-between gap-3">
        <div>
          <span className="text-[0.75rem] font-medium text-[var(--text-muted)] block">
            {isBn ? 'ক্লাউড স্টোরেজ ফ্রি হয়েছে' : 'Cloud Storage Freed'}
          </span>
          <span className="text-[1.5rem] font-semibold text-[var(--text-primary)] tabular-nums mt-1 block leading-tight">
            {formatStorageBytes(totalFreedBytes)}
          </span>
        </div>
        <div className="w-9 h-9 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
          <HardDrive size={18} />
        </div>
      </div>
    </div>
  )
})
