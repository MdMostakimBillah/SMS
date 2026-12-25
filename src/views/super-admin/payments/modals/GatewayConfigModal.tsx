import React from 'react'
import { Building2, ChevronDown, Save, Settings2 } from 'lucide-react'
import type {
  BankAccountConfig,
  GatewayAccountConfig,
  PaymentGatewaysConfig,
  PaymentMethodType,
} from '@/lib/api'
import { PortalModalShell } from '@/components/shared/PortalModalShell'
import { PaymentMethodLogo } from '@/components/ui/PaymentMethodLogo'
import {
  GATEWAY_KEYS,
  GATEWAY_METAS,
  type MobileGatewayKey,
  getMobileGatewayConfig,
  isBankGateway,
  isGatewayEnabled,
} from '@/lib/paymentGateways'

interface GatewayConfigModalProps {
  open: boolean
  isBn: boolean
  activeTab: PaymentMethodType
  config: PaymentGatewaysConfig
  onTabChange: (tab: PaymentMethodType) => void
  onChange: React.Dispatch<React.SetStateAction<PaymentGatewaysConfig>>
  onSave: (e: React.FormEvent) => void
  onClose: () => void
}

/**
 * Super Admin modal to configure all 5 Bangladeshi receiving payment rails with live preview.
 */
export const GatewayConfigModal = React.memo(function GatewayConfigModal({
  open,
  isBn,
  activeTab,
  config,
  onTabChange,
  onChange,
  onSave,
  onClose,
}: GatewayConfigModalProps) {
  const meta = GATEWAY_METAS[activeTab]
  const isBank = isBankGateway(activeTab)
  const bankCfg = config.bank
  const mobileCfg = isBank ? null : getMobileGatewayConfig(config, activeTab)
  const isActive = isGatewayEnabled(config, activeTab)

  const updateMobileField = <K extends keyof GatewayAccountConfig>(
    key: MobileGatewayKey,
    field: K,
    value: GatewayAccountConfig[K]
  ) => {
    onChange((prev) => ({
      ...prev,
      [key]: {
        ...getMobileGatewayConfig(prev, key),
        [field]: value,
      },
    }))
  }

  const updateBankField = <K extends keyof BankAccountConfig>(
    field: K,
    value: BankAccountConfig[K]
  ) => {
    onChange((prev) => ({
      ...prev,
      bank: {
        ...prev.bank,
        [field]: value,
      },
    }))
  }

  return (
    <PortalModalShell
      open={open}
      title={isBn ? 'বাংলাদেশি পেমেন্ট গেটওয়ে সেটআপ' : 'Setup Bangladeshi Payment Gateways'}
      subtitle={
        isBn
          ? 'প্রতিষ্ঠানগুলো কোন নম্বরে বা ব্যাংক অ্যাকাউন্টে পেমেন্ট পাঠাবে তা নির্ধারণ করুন'
          : 'Configure receiving numbers and payment guidance shown to institutions'
      }
      icon={<Settings2 size={17} style={{ color: meta.color }} />}
      accentColor={meta.color}
      titleId="gateway-config-modal-title"
      onClose={onClose}
      closeLabel={isBn ? 'বন্ধ করুন' : 'Close dialog'}
      maxWidthClass="max-w-3xl"
    >
      <form onSubmit={onSave} className="space-y-3">
        {/* Rail Tabs */}
        <div
          role="tablist"
          aria-label={isBn ? 'পেমেন্ট গেটওয়ে ট্যাব' : 'Payment gateway rails'}
          className="grid grid-cols-2 sm:grid-cols-5 gap-2"
        >
          {GATEWAY_KEYS.map((gk) => {
            const gMeta = GATEWAY_METAS[gk]
            const active = isGatewayEnabled(config, gk)
            const selected = activeTab === gk
            return (
              <button
                key={gk}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onTabChange(gk)}
                className={`p-2 rounded-xl border text-left transition-[border-color,box-shadow] cursor-pointer flex flex-col gap-1.5 ${
                  selected
                    ? 'bg-[var(--bg-secondary)] shadow-xs'
                    : 'bg-[var(--bg-primary)] border-[var(--border)] hover:bg-[var(--bg-secondary)]/60'
                }`}
                style={
                  selected
                    ? { borderColor: gMeta.color, boxShadow: `0 0 0 1px ${gMeta.color}30` }
                    : undefined
                }
              >
                <div className="flex items-center justify-between gap-1.5 w-full">
                  <span className="w-11 h-6 rounded-md bg-white flex items-center justify-center px-1.5 py-0.5 overflow-hidden shrink-0 border border-black/10">
                    <PaymentMethodLogo method={gk} size={14} variant="raw" />
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[0.625rem] font-medium shrink-0 ${
                      active
                        ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                        : 'bg-[var(--bg-secondary)] text-[var(--text-muted)]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        active ? 'bg-emerald-500' : 'bg-[var(--text-muted)]'
                      }`}
                    />
                    {active ? (isBn ? 'চালু' : 'On') : (isBn ? 'বন্ধ' : 'Off')}
                  </span>
                </div>
                <div className="text-[0.8125rem] font-semibold text-[var(--text-primary)] leading-tight whitespace-nowrap">
                  {gMeta.name}
                </div>
              </button>
            )
          })}
        </div>

        {/* Enable / Disable Toggle Banner */}
        <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)]/55 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-14 h-9 rounded-lg bg-white border border-black/10 flex items-center justify-center px-2 py-1 overflow-hidden shrink-0 shadow-2xs">
              <PaymentMethodLogo method={activeTab} size={22} variant="raw" />
            </span>
            <div className="min-w-0">
              <div className="text-[0.875rem] font-semibold text-[var(--text-primary)] flex items-center gap-2 flex-wrap">
                <span>
                  {meta.name} ({meta.nameBn})
                </span>
                <span
                  className="text-[0.6875rem] font-medium px-2 py-0.5 rounded-full"
                  style={{ background: meta.bgLight, color: meta.color }}
                >
                  {meta.tag}
                </span>
              </div>
              <p className="text-[0.75rem] text-[var(--text-muted)] m-0 mt-0.5">
                {isBn
                  ? 'সক্রিয় থাকলে চেকআউট পেজে এই গেটওয়েটি প্রদর্শিত হবে'
                  : 'Visible to schools during subscription checkout when enabled'}
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2.5 px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border)] cursor-pointer shrink-0 select-none hover:border-[var(--brand)]/50 transition-colors">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => {
                if (isBank) {
                  updateBankField('active', e.target.checked)
                } else {
                  updateMobileField(activeTab, 'active', e.target.checked)
                }
              }}
              className="w-4 h-4 accent-[var(--brand)] rounded cursor-pointer"
            />
            <span className="text-[0.8125rem] font-medium text-[var(--text-primary)] whitespace-nowrap">
              {isBn ? 'সক্রিয়' : `Enable ${meta.name} Gateway`}
            </span>
          </label>
        </div>

        {/* Gateway Specific Form Fields */}
        {isBank ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1">
                {isBn ? 'ব্যাংকের নাম' : 'Bank Name'}
              </label>
              <input
                type="text"
                value={bankCfg.bankName}
                onChange={(e) => updateBankField('bankName', e.target.value)}
                required
                className="w-full h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/20 transition-[border-color,box-shadow]"
              />
            </div>

            <div>
              <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1">
                {isBn ? 'অ্যাকাউন্টের নাম (Account Name)' : 'Account Holder Name'}
              </label>
              <input
                type="text"
                value={bankCfg.accountName}
                onChange={(e) => updateBankField('accountName', e.target.value)}
                required
                className="w-full h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/20 transition-[border-color,box-shadow]"
              />
            </div>

            <div>
              <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1">
                {isBn ? 'ব্যাংক অ্যাকাউন্ট নম্বর' : 'Bank Account Number'}
              </label>
              <input
                type="text"
                value={bankCfg.accountNumber}
                onChange={(e) => updateBankField('accountNumber', e.target.value)}
                required
                className="w-full h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-mono tabular-nums outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/20 transition-[border-color,box-shadow]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1">
                  {isBn ? 'শাখা (Branch)' : 'Branch'}
                </label>
                <input
                  type="text"
                  value={bankCfg.branch}
                  onChange={(e) => updateBankField('branch', e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/20 transition-[border-color,box-shadow]"
                />
              </div>
              <div>
                <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1">
                  {isBn ? 'রাউটিং নম্বর' : 'Routing No.'}
                </label>
                <input
                  type="text"
                  value={bankCfg.routingNumber || ''}
                  onChange={(e) => updateBankField('routingNumber', e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-mono tabular-nums outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/20 transition-[border-color,box-shadow]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1">
                {isBn ? 'ইংরেজি নির্দেশনা' : 'Instructions (English)'}
              </label>
              <textarea
                rows={3}
                value={bankCfg.instructions}
                onChange={(e) => updateBankField('instructions', e.target.value)}
                className="w-full min-h-[4.25rem] py-1.5 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] leading-snug outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/20 resize-y transition-[border-color,box-shadow]"
              />
            </div>

            <div>
              <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1">
                {isBn ? 'বাংলা নির্দেশনা' : 'Instructions (Bengali)'}
              </label>
              <textarea
                rows={3}
                value={bankCfg.instructionsBn}
                onChange={(e) => updateBankField('instructionsBn', e.target.value)}
                className="w-full min-h-[4.25rem] py-1.5 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] leading-snug outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/20 resize-y transition-[border-color,box-shadow]"
              />
            </div>
          </div>
        ) : (
          mobileCfg && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1">
                  {isBn ? `${meta.nameBn} প্রাপক নম্বর` : `${meta.name} Receiving Number`}
                </label>
                <input
                  type="text"
                  value={mobileCfg.number}
                  onChange={(e) => updateMobileField(activeTab, 'number', e.target.value)}
                  placeholder="017xxxxxxxx"
                  required
                  className="w-full h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-mono tabular-nums outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/20 transition-[border-color,box-shadow]"
                />
              </div>

              <div>
                <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1">
                  {isBn ? 'অ্যাকাউন্টের ধরন' : 'Account Type'}
                </label>
                <div className="relative">
                  <select
                    value={mobileCfg.type}
                    onChange={(e) =>
                      updateMobileField(
                        activeTab,
                        'type',
                        e.target.value as GatewayAccountConfig['type']
                      )
                    }
                    className="w-full h-9 pl-3 pr-9 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] appearance-none cursor-pointer outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/20 transition-[border-color,box-shadow]"
                  >
                    <option value="merchant">Merchant (Payment Option)</option>
                    <option value="personal">Personal (Send Money)</option>
                    <option value="agent">Agent</option>
                  </select>
                  <ChevronDown
                    size={15}
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1">
                  {isBn ? 'ইংরেজি নির্দেশনা' : 'Instructions (English)'}
                </label>
                <textarea
                  rows={3}
                  value={mobileCfg.instructions}
                  onChange={(e) => updateMobileField(activeTab, 'instructions', e.target.value)}
                  className="w-full min-h-[4.25rem] py-1.5 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] leading-snug outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/20 resize-y transition-[border-color,box-shadow]"
                />
              </div>

              <div>
                <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1">
                  {isBn ? 'বাংলা নির্দেশনা' : 'Instructions (Bengali)'}
                </label>
                <textarea
                  rows={3}
                  value={mobileCfg.instructionsBn}
                  onChange={(e) => updateMobileField(activeTab, 'instructionsBn', e.target.value)}
                  className="w-full min-h-[4.25rem] py-1.5 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] leading-snug outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/20 resize-y transition-[border-color,box-shadow]"
                />
              </div>
            </div>
          )
        )}

        {/* Live Institution Checkout Preview */}
        <div className="p-2.5 rounded-xl bg-[var(--bg-secondary)]/55 border border-[var(--border)] space-y-1.5">
          <div className="flex items-center justify-between text-[0.75rem] font-medium text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
              <Building2 size={13} />
              {isBn ? 'প্রতিষ্ঠান চেকআউট প্রিভিউ' : 'Institution Checkout Preview'}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[0.6875rem] font-medium ${
                isActive
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-[var(--bg-primary)] text-[var(--text-muted)] border border-[var(--border)]'
              }`}
            >
              {isActive ? (isBn ? 'দৃশ্যমান' : 'Shown to schools') : (isBn ? 'লুকানো' : 'Hidden')}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border)] flex items-center gap-3">
            <span className="w-12 h-8 rounded-lg bg-white border border-black/10 flex items-center justify-center px-1.5 py-1 overflow-hidden shrink-0">
              <PaymentMethodLogo method={activeTab} size={20} variant="raw" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[0.8125rem] font-semibold text-[var(--text-primary)] font-mono tabular-nums truncate">
                {isBank ? bankCfg.accountNumber || '—' : mobileCfg?.number || '—'}
              </div>
              <div className="text-[0.75rem] text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                {isBank
                  ? `${bankCfg.bankName} • ${bankCfg.branch}`
                  : `${meta.name} ${mobileCfg?.type || 'merchant'} • ${
                      (isBn ? mobileCfg?.instructionsBn : mobileCfg?.instructions) || ''
                    }`}
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--border)]">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-[var(--border)] bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[0.8125rem] font-medium cursor-pointer hover:bg-[var(--bg-secondary)] transition-colors"
          >
            {isBn ? 'বাতিল' : 'Cancel'}
          </button>
          <button
            type="submit"
            className="h-9 px-5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white border-none text-[0.8125rem] font-medium flex items-center gap-2 cursor-pointer shadow-xs transition-colors"
          >
            <Save size={15} />
            {isBn ? 'সব গেটওয়ে সংরক্ষণ করুন' : 'Save All Gateways'}
          </button>
        </div>
      </form>
    </PortalModalShell>
  )
})
