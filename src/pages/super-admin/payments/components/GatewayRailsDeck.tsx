import React from 'react'
import { Check, Copy, SlidersHorizontal } from 'lucide-react'
import type { PaymentGatewaysConfig, PaymentMethodType } from '@/lib/api'
import { PaymentMethodLogo } from '@/components/ui/PaymentMethodLogo'
import {
  GATEWAY_KEYS,
  GATEWAY_METAS,
  formatCurrencyBdt,
  getGatewayDisplayAccount,
  isGatewayEnabled,
} from '@/lib/paymentGateways'
import type { TreasuryStats } from './TreasurySummaryGrid'

interface GatewayRailsDeckProps {
  isBn: boolean
  gatewaysConfig: PaymentGatewaysConfig
  byGateway: TreasuryStats['byGateway']
  copiedId: string | null
  gatewayFilter: 'all' | PaymentMethodType
  onCopy: (text: string, copyKey: string) => void
  onConfigureGateway: (gateway: PaymentMethodType) => void
  onSelectGatewayFilter: (gateway: 'all' | PaymentMethodType) => void
}

/**
 * Receiving Gateways Deck showing active status, receiving number/account, and settled rail volume.
 */
export const GatewayRailsDeck = React.memo(function GatewayRailsDeck({
  isBn,
  gatewaysConfig,
  byGateway,
  copiedId,
  gatewayFilter,
  onCopy,
  onConfigureGateway,
  onSelectGatewayFilter,
}: GatewayRailsDeckProps) {
  return (
    <section aria-label={isBn ? 'পেমেন্ট রিসিভিং গেটওয়ে' : 'Receiving payment gateways'} className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[0.875rem] font-semibold text-[var(--text-primary)] m-0">
          {isBn ? 'পেমেন্ট রিসিভিং গেটওয়ে সমূহ' : 'Receiving Gateways & Account Rails'}
        </h2>
        <span className="text-[0.75rem] text-[var(--text-muted)]">
          {isBn ? 'যেকোনো গেটওয়ে কনফিগার করতে ক্লিক করুন' : 'Configure active accounts or copy numbers'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {GATEWAY_KEYS.map((key) => {
          const meta = GATEWAY_METAS[key]
          const isActive = isGatewayEnabled(gatewaysConfig, key)
          const account = getGatewayDisplayAccount(gatewaysConfig, key)
          const stats = byGateway[key]
          const copyKey = `rail-${key}`
          const isFiltered = gatewayFilter === key

          return (
            <div
              key={key}
              className={`rounded-xl bg-[var(--bg-primary)] border transition-all overflow-hidden flex flex-col justify-between ${
                isFiltered
                  ? 'border-[var(--brand)] shadow-sm'
                  : 'border-[var(--border)] shadow-xs hover:border-[var(--text-muted)]/40'
              }`}
            >
              {/* Brand 2px top accent hairline */}
              <div className="h-[2px] w-full" style={{ backgroundColor: meta.color }} />

              <div className="p-3.5 space-y-3">
                {/* Identity & Live Status */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-white border border-black/8 shadow-xs flex items-center justify-center shrink-0 p-1">
                      <PaymentMethodLogo method={key} size={26} variant="raw" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[0.875rem] font-semibold text-[var(--text-primary)] leading-tight truncate">
                        {isBn ? meta.nameBn : meta.name}
                      </div>
                      <div className="text-[0.6875rem] text-[var(--text-muted)] mt-0.5 truncate">
                        {account.secondary}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.6875rem] font-medium shrink-0 ${
                      isActive
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                        : 'bg-[var(--bg-secondary)] text-[var(--text-muted)] border border-[var(--border)]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isActive ? 'bg-emerald-500' : 'bg-[var(--text-muted)]'
                      }`}
                    />
                    {isActive ? (isBn ? 'সক্রিয়' : 'Active') : (isBn ? 'বন্ধ' : 'Paused')}
                  </span>
                </div>

                {/* Receiving Account Number + Copy */}
                <div className="px-2.5 py-2 rounded-lg bg-[var(--bg-secondary)]/70 border border-[var(--border)] flex items-center justify-between gap-2">
                  <span
                    className="font-mono text-[0.75rem] font-medium text-[var(--text-primary)] tabular-nums truncate"
                    title={account.primary}
                  >
                    {account.primary}
                  </span>
                  <button
                    type="button"
                    onClick={() => onCopy(account.primary, copyKey)}
                    aria-label={isBn ? `${meta.nameBn} নম্বর কপি করুন` : `Copy ${meta.name} account`}
                    title={isBn ? 'নম্বর কপি করুন' : 'Copy account number'}
                    className="p-1 rounded-md hover:bg-[var(--bg-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border-none bg-transparent cursor-pointer shrink-0 transition-colors"
                  >
                    {copiedId === copyKey ? (
                      <Check size={13} className="text-emerald-500" />
                    ) : (
                      <Copy size={13} />
                    )}
                  </button>
                </div>

                {/* Rail Settled Stats & Actions */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onSelectGatewayFilter(isFiltered ? 'all' : key)}
                    aria-label={
                      isBn ? `${meta.nameBn} লেনদেন দেখুন` : `Filter ledger by ${meta.name}`
                    }
                    className="text-left border-none bg-transparent p-0 cursor-pointer group"
                  >
                    <span className="block text-[0.8125rem] font-semibold text-[var(--text-primary)] tabular-nums group-hover:underline">
                      {formatCurrencyBdt(stats.amount)}
                    </span>
                    <span className="block text-[0.6875rem] text-[var(--text-muted)] tabular-nums">
                      {stats.count} {isBn ? 'টি পেমেন্ট' : 'txns'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onConfigureGateway(key)}
                    aria-label={isBn ? `${meta.nameBn} কনফিগার করুন` : `Configure ${meta.name}`}
                    className="h-7 px-2.5 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--bg-secondary)]/80 border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[0.75rem] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                  >
                    <SlidersHorizontal size={12} />
                    {isBn ? 'সেটআপ' : 'Configure'}
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
})
