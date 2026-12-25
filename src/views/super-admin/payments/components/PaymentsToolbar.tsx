import React, { useRef } from 'react'
import { Search, X } from 'lucide-react'
import type { PaymentMethodType } from '@/lib/api'
import { useTabSlider } from '@/hooks/useTabSlider'
import { PaymentMethodLogo } from '@/components/ui/PaymentMethodLogo'
import { GATEWAY_KEYS, GATEWAY_METAS } from '@/lib/paymentGateways'

export type PaymentStatusFilter = 'all' | 'pending' | 'approved' | 'rejected'

interface PaymentsToolbarProps {
  isBn: boolean
  activeTab: PaymentStatusFilter
  onTabChange: (tab: PaymentStatusFilter) => void
  gatewayFilter: 'all' | PaymentMethodType
  onGatewayFilterChange: (gateway: 'all' | PaymentMethodType) => void
  search: string
  onSearchChange: (value: string) => void
  totalCount: number
  pendingCount: number
  approvedCount: number
  rejectedCount: number
  gatewayCounts: Record<PaymentMethodType, number>
}

/**
 * Filter bar containing status tabs, gateway rail selector pills, and transaction search.
 */
export const PaymentsToolbar = React.memo(function PaymentsToolbar({
  isBn,
  activeTab,
  onTabChange,
  gatewayFilter,
  onGatewayFilterChange,
  search,
  onSearchChange,
  totalCount,
  pendingCount,
  approvedCount,
  rejectedCount,
  gatewayCounts,
}: PaymentsToolbarProps) {
  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const sliderRef = useRef<HTMLDivElement>(null)

  useTabSlider({
    activeTab,
    tabRefs,
    sliderRef,
    scrollIntoView: true,
  })

  const tabs: Array<{ id: PaymentStatusFilter; label: string; count: number }> = [
    { id: 'all', label: isBn ? 'সকল' : 'All Payments', count: totalCount },
    { id: 'pending', label: isBn ? 'অপেক্ষমাণ' : 'Pending', count: pendingCount },
    { id: 'approved', label: isBn ? 'অনুমোদিত' : 'Approved', count: approvedCount },
    { id: 'rejected', label: isBn ? 'বাতিল' : 'Rejected', count: rejectedCount },
  ]

  return (
    <div className="space-y-3">
      {/* Status Tabs + Search Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label={isBn ? 'পেমেন্ট স্ট্যাটাস ফিল্টার' : 'Payment status filter'}
          className="relative inline-flex items-center p-1 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] overflow-x-auto max-w-full"
        >
          <div
            ref={sliderRef}
            aria-hidden="true"
            className="absolute top-1 bottom-1 rounded-lg bg-[var(--bg-primary)] border border-[var(--border)] shadow-xs transition-all duration-200 pointer-events-none"
          />
          {tabs.map((tab) => {
            const isSelected = activeTab === tab.id
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  if (el) tabRefs.current.set(tab.id, el)
                  else tabRefs.current.delete(tab.id)
                }}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => onTabChange(tab.id)}
                className={`relative z-10 px-3 py-1.5 rounded-lg text-[0.8125rem] font-medium border-none bg-transparent cursor-pointer transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                  isSelected
                    ? 'text-[var(--text-primary)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.25 rounded-md text-[0.6875rem] font-medium tabular-nums ${
                    isSelected
                      ? 'bg-[var(--brand)]/15 text-[var(--brand)]'
                      : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border border-[var(--border)]/60'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            )
          })}
        </div>

        {/* Search Input */}
        <div className="relative w-full md:w-80">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={
              isBn ? 'স্কুল, EIIN, TrxID বা নম্বর খুঁজুন...' : 'Search school, EIIN, TrxID, sender...'
            }
            className="w-full h-9 pl-9 pr-8 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-[var(--brand)] transition-colors"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label={isBn ? 'অনুসন্ধান মুছুন' : 'Clear search'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] border-none bg-transparent p-0.5 cursor-pointer"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Gateway Method Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onGatewayFilterChange('all')}
          className={`h-8 px-3 rounded-lg text-[0.75rem] font-medium border cursor-pointer transition-all inline-flex items-center gap-1.5 ${
            gatewayFilter === 'all'
              ? 'bg-[var(--brand)]/12 text-[var(--brand)] border-[var(--brand)]/50 font-semibold shadow-2xs'
              : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border-[var(--border)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <span>{isBn ? 'সব গেটওয়ে' : 'All Gateways'}</span>
          <span className="tabular-nums opacity-80">({totalCount})</span>
        </button>

        {GATEWAY_KEYS.map((gk) => {
          const meta = GATEWAY_METAS[gk]
          const isSelected = gatewayFilter === gk
          const count = gatewayCounts[gk] || 0

          return (
            <button
              key={gk}
              type="button"
              onClick={() => onGatewayFilterChange(gk)}
              className={`h-8 pl-1.5 pr-2.5 rounded-lg text-[0.75rem] font-medium border cursor-pointer transition-all inline-flex items-center gap-2 ${
                isSelected
                  ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] font-semibold shadow-2xs'
                  : 'bg-[var(--bg-primary)] border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
              }`}
              style={
                isSelected
                  ? { borderColor: meta.color, boxShadow: `0 0 0 1px ${meta.color}30` }
                  : undefined
              }
            >
              <span className="w-7 h-5 rounded bg-white border border-black/10 inline-flex items-center justify-center px-1 py-0.5 overflow-hidden shrink-0">
                <PaymentMethodLogo method={gk} size={13} variant="raw" />
              </span>
              <span>{isBn ? meta.nameBn : meta.name}</span>
              <span className="text-[0.6875rem] text-[var(--text-muted)] tabular-nums">
                ({count})
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
})
