import React from 'react'
import { Building2, Save, Settings2 } from 'lucide-react'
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
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={onSave} className="space-y-4">
        {/* Rail Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {GATEWAY_KEYS.map((gk) => {
            const gMeta = GATEWAY_METAS[gk]
            const active = isGatewayEnabled(config, gk)
            const selected = activeTab === gk
            return (
              <button
                key={gk}
                type="button"
                onClick={() => onTabChange(gk)}
                className={`px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                  selected
                    ? 'bg-[var(--bg-secondary)] shadow-xs'
                    : 'bg-[var(--bg-primary)] border-[var(--border)] hover:bg-[var(--bg-secondary)]/60'
                }`}
                style={selected ? { borderColor: gMeta.color } : undefined}
              >
                <span className="w-6 h-6 rounded-md bg-white flex items-center justify-center p-0.5 shrink-0 border border-black/5">
                  <PaymentMethodLogo method={gk} size={18} variant="raw" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[0.75rem] font-semibold text-[var(--text-primary)] truncate">
                    {gMeta.name}
                  </div>
                  <div className="flex items-center gap-1 text-[0.625rem] text-[var(--text-muted)]">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        active ? 'bg-emerald-500' : 'bg-[var(--text-muted)]'
                      }`}
                    />
                    {active ? (isBn ? 'চালু' : 'On') : (isBn ? 'বন্ধ' : 'Off')}
                  </div>
                </div>
              </button>
            )
          })}
        </div>

        {/* Enable / Disable Toggle Banner */}
        <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)]/55 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-white border border-black/8 flex items-center justify-center p-1 shrink-0">
              <PaymentMethodLogo method={activeTab} size={24} variant="raw" />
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
              <p className="text-[0.75rem] text-[var(--text-muted)] m-0">
                {isBn
                  ? 'সক্রিয় থাকলে চেকআউট পেজে এই গেটওয়েটি প্রদর্শিত হবে'
                  : 'Visible to schools during subscription checkout when enabled'}
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 cursor-pointer shrink-0 select-none">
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
            <span className="text-[0.8125rem] font-medium text-[var(--text-primary)]">
              {isBn ? 'সক্রিয়' : `Enable ${meta.name} Gateway`}
            </span>
          </label>
        </div>

        {/* Gateway Specific Form Fields */}
        {isBank ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[0.75rem] font-medium text-[var(--text-muted)] mb-1">
                {isBn ? 'ব্যাংকের নাম' : 'Bank Name'}
              </label>
              <input
                type="text"
                value={bankCfg.bankName}
                onChange={(e) => updateBankField('bankName', e.target.value)}
                required
                className="w-full py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div>
              <label className="block text-[0.75rem] font-medium text-[var(--text-muted)] mb-1">
                {isBn ? 'অ্যাকাউন্টের নাম (Account Name)' : 'Account Holder Name'}
              </label>
              <input
                type="text"
                value={bankCfg.accountName}
                onChange={(e) => updateBankField('accountName', e.target.value)}
                required
                className="w-full py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div>
              <label className="block text-[0.75rem] font-medium text-[var(--text-muted)] mb-1">
                {isBn ? 'ব্যাংক অ্যাকাউন্ট নম্বর' : 'Bank Account Number'}
              </label>
              <input
                type="text"
                value={bankCfg.accountNumber}
                onChange={(e) => updateBankField('accountNumber', e.target.value)}
                required
                className="w-full py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-mono tabular-nums outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[0.75rem] font-medium text-[var(--text-muted)] mb-1">
                  {isBn ? 'শাখা (Branch)' : 'Branch'}
                </label>
                <input
                  type="text"
                  value={bankCfg.branch}
                  onChange={(e) => updateBankField('branch', e.target.value)}
                  className="w-full py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-[var(--brand)]"
                />
              </div>
              <div>
                <label className="block text-[0.75rem] font-medium text-[var(--text-muted)] mb-1">
                  {isBn ? 'রাউটিং নম্বর' : 'Routing No.'}
                </label>
                <input
                  type="text"
                  value={bankCfg.routingNumber || ''}
                  onChange={(e) => updateBankField('routingNumber', e.target.value)}
                  className="w-full py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-mono tabular-nums outline-none focus:border-[var(--brand)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[0.75rem] font-medium text-[var(--text-muted)] mb-1">
                {isBn ? 'ইংরেজি নির্দেশনা' : 'Instructions (English)'}
              </label>
              <textarea
                rows={2}
                value={bankCfg.instructions}
                onChange={(e) => updateBankField('instructions', e.target.value)}
                className="w-full py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-[var(--brand)] resize-none"
              />
            </div>

            <div>
              <label className="block text-[0.75rem] font-medium text-[var(--text-muted)] mb-1">
                {isBn ? 'বাংলা নির্দেশনা' : 'Instructions (Bengali)'}
              </label>
              <textarea
                rows={2}
                value={bankCfg.instructionsBn}
                onChange={(e) => updateBankField('instructionsBn', e.target.value)}
                className="w-full py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-[var(--brand)] resize-none"
              />
            </div>
          </div>
        ) : (
          mobileCfg && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[0.75rem] font-medium text-[var(--text-muted)] mb-1">
                  {isBn ? `${meta.nameBn} প্রাপক নম্বর` : `${meta.name} Receiving Number`}
                </label>
                <input
                  type="text"
                  value={mobileCfg.number}
                  onChange={(e) => updateMobileField(activeTab, 'number', e.target.value)}
                  placeholder="017xxxxxxxx"
                  required
                  className="w-full py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-mono tabular-nums outline-none focus:border-[var(--brand)]"
                />
              </div>

              <div>
                <label className="block text-[0.75rem] font-medium text-[var(--text-muted)] mb-1">
                  {isBn ? 'অ্যাকাউন্টের ধরন' : 'Account Type'}
                </label>
                <select
                  value={mobileCfg.type}
                  onChange={(e) =>
                    updateMobileField(
                      activeTab,
                      'type',
                      e.target.value as GatewayAccountConfig['type']
                    )
                  }
                  className="w-full py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-[var(--brand)]"
                >
                  <option value="merchant">Merchant (Payment Option)</option>
                  <option value="personal">Personal (Send Money)</option>
                  <option value="agent">Agent</option>
                </select>
              </div>

              <div>
                <label className="block text-[0.75rem] font-medium text-[var(--text-muted)] mb-1">
                  {isBn ? 'ইংরেজি নির্দেশনা' : 'Instructions (English)'}
                </label>
                <textarea
                  rows={2}
                  value={mobileCfg.instructions}
                  onChange={(e) => updateMobileField(activeTab, 'instructions', e.target.value)}
                  className="w-full py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-[var(--brand)] resize-none"
                />
              </div>

              <div>
                <label className="block text-[0.75rem] font-medium text-[var(--text-muted)] mb-1">
                  {isBn ? 'বাংলা নির্দেশনা' : 'Instructions (Bengali)'}
                </label>
                <textarea
                  rows={2}
                  value={mobileCfg.instructionsBn}
                  onChange={(e) => updateMobileField(activeTab, 'instructionsBn', e.target.value)}
                  className="w-full py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] outline-none focus:border-[var(--brand)] resize-none"
                />
              </div>
            </div>
          )
        )}

        {/* Live Institution Checkout Preview */}
        <div className="p-3 rounded-xl bg-[var(--bg-secondary)]/50 border border-[var(--border)] space-y-1.5">
          <div className="flex items-center justify-between text-[0.6875rem] font-medium text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <Building2 size={12} />
              {isBn ? 'প্রতিষ্ঠান চেকআউট প্রিভিউ' : 'Institution Checkout Preview'}
            </span>
            <span>{isActive ? (isBn ? 'দৃশ্যমান' : 'Shown to schools') : (isBn ? 'লুকানো' : 'Hidden')}</span>
          </div>
          <div className="p-2.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-white border border-black/5 flex items-center justify-center p-1 shrink-0">
                <PaymentMethodLogo method={activeTab} size={20} variant="raw" />
              </span>
              <div className="min-w-0">
                <div className="text-[0.8125rem] font-semibold text-[var(--text-primary)] font-mono tabular-nums truncate">
                  {isBank ? bankCfg.accountNumber || '—' : mobileCfg?.number || '—'}
                </div>
                <div className="text-[0.6875rem] text-[var(--text-muted)] truncate">
                  {isBank
                    ? `${bankCfg.bankName} • ${bankCfg.branch}`
                    : `${meta.name} ${mobileCfg?.type || 'merchant'} • ${
                        (isBn ? mobileCfg?.instructionsBn : mobileCfg?.instructions) || ''
                      }`}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--border)]">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-[var(--border)] bg-transparent text-[var(--text-secondary)] text-[0.8125rem] font-medium cursor-pointer hover:bg-[var(--bg-secondary)]"
          >
            {isBn ? 'বাতিল' : 'Cancel'}
          </button>
          <button
            type="submit"
            className="h-9 px-5 rounded-lg bg-[var(--brand)] hover:opacity-95 text-white border-none text-[0.8125rem] font-medium flex items-center gap-2 cursor-pointer transition-opacity"
          >
            <Save size={15} />
            {isBn ? 'সব গেটওয়ে সংরক্ষণ করুন' : 'Save All Gateways'}
          </button>
        </div>
      </form>
    </PortalModalShell>
  )
})
