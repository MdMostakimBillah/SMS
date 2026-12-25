import React from 'react'
import { CheckCircle2, Clock, HardDrive, Laptop } from 'lucide-react'
import { formatStorageBytes } from '@/lib/formatBytes'

interface RequestsSummaryBarProps {
  isBn: boolean
  pendingCount: number
  awaitingPullCount: number
  completedCount: number
  totalFreedBytes: number
  activeFilter: string
  onSelectFilter: (filter: string) => void
}

/**
 * 4-card KPI strip aligned with the Dashboard stat card layout and surface tokens.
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
  const cards = [
    {
      id: 'pending',
      label: isBn ? 'অপেক্ষমাণ অনুমোদন' : 'Pending Approvals',
      value: String(pendingCount),
      hint: isBn ? 'পর্যালোচনা বাকি' : 'Needs review',
      icon: Clock,
      iconClass: 'bg-amber-500/10 text-amber-500',
      interactive: true,
    },
    {
      id: 'approved_awaiting_local_pull',
      label: isBn ? 'পিসি ট্রান্সফার বাকি' : 'Awaiting PC Transfer',
      value: String(awaitingPullCount),
      hint: isBn ? 'ডাউনলোডের অপেক্ষায়' : 'Ready for school pull',
      icon: Laptop,
      iconClass: 'bg-blue-500/10 text-blue-500',
      interactive: true,
    },
    {
      id: 'completed',
      label: isBn ? 'সম্পন্ন মাইগ্রেশন' : 'Completed Switches',
      value: String(completedCount),
      hint: isBn ? 'সফলভাবে সম্পন্ন' : 'Verified switches',
      icon: CheckCircle2,
      iconClass: 'bg-emerald-500/10 text-emerald-500',
      interactive: true,
    },
    {
      id: 'freed',
      label: isBn ? 'ক্লাউড স্টোরেজ ফ্রি হয়েছে' : 'Cloud Storage Freed',
      value: formatStorageBytes(totalFreedBytes),
      hint: isBn ? 'মোট পরিষ্কারকৃত স্পেস' : 'Reclaimed cloud quota',
      icon: HardDrive,
      iconClass: 'bg-indigo-500/10 text-[var(--brand)]',
      interactive: false,
    },
  ]

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {cards.map((card) => {
        const Icon = card.icon
        const isActive = card.interactive && activeFilter === card.id
        const baseCls =
          'rounded-xl border bg-[var(--surface)] px-4 py-3.5 transition-[border-color,box-shadow,background-color] duration-150 flex items-center gap-3 text-left [box-shadow:var(--shadow-xs)]'

        if (!card.interactive) {
          return (
            <div key={card.id} className={`${baseCls} border-[var(--border)]`}>
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${card.iconClass}`}>
                <Icon size={17} />
              </div>
              <div className="min-w-0">
                <div className="text-[1.1875rem] font-bold text-[var(--text-primary)] tabular-nums leading-tight truncate">
                  {card.value}
                </div>
                <div className="text-[0.75rem] font-medium text-[var(--text-secondary)] truncate mt-0.5">
                  {card.label}
                </div>
                <div className="text-[0.6875rem] text-[var(--text-secondary)] opacity-80 truncate">
                  {card.hint}
                </div>
              </div>
            </div>
          )
        }

        return (
          <button
            key={card.id}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelectFilter(isActive ? 'all' : card.id)}
            className={`${baseCls} cursor-pointer ${
              isActive
                ? 'border-[var(--brand)] ring-1 ring-indigo-500/25 bg-indigo-500/5'
                : 'border-[var(--border)] hover:border-[var(--border-2)] hover:[box-shadow:var(--shadow-sm)]'
            }`}
          >
            <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${card.iconClass}`}>
              <Icon size={17} />
            </div>
            <div className="min-w-0">
              <div className="text-[1.1875rem] font-bold text-[var(--text-primary)] tabular-nums leading-tight truncate">
                {card.value}
              </div>
              <div className="text-[0.75rem] font-medium text-[var(--text-secondary)] truncate mt-0.5">
                {card.label}
              </div>
              <div className="text-[0.6875rem] text-[var(--text-secondary)] opacity-80 truncate">
                {isActive ? (isBn ? 'ফিল্টার সক্রিয়' : 'Filtered') : card.hint}
              </div>
            </div>
          </button>
        )
      })}
    </div>
  )
})
