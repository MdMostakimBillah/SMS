import React from 'react'
import { Check, Copy, CreditCard, HelpCircle } from 'lucide-react'
import { PaymentMethodLogo } from '@/components/ui/PaymentMethodLogo'
import {
  DEFAULT_GATEWAYS_CONFIG,
  type PaymentGatewaysConfig,
  type PaymentMethodType,
} from '@/store/institutionPaymentStore'
import {
  GATEWAY_KEYS,
  GATEWAY_METAS,
  getMobileGatewayConfig,
  isBankGateway,
  isGatewayEnabled,
} from '@/lib/paymentGateways'

interface GatewaySelectorSectionProps {
  isBn: boolean
  gatewaysConfig: PaymentGatewaysConfig
  selectedGateway: PaymentMethodType
  onSelectGateway: (gateway: PaymentMethodType) => void
  payableAmount: number
  referenceCode: string
  copiedNumber: boolean
  copiedBankAcc: boolean
  copiedRef: boolean
  onCopyNumber: (value: string) => void
  onCopyBankAccount: (value: string) => void
  onCopyReference: () => void
}

/**
 * Payment gateway cards grid (clean, without top color lines) and official receiving instructions.
 */
export const GatewaySelectorSection = React.memo(function GatewaySelectorSection({
  isBn,
  gatewaysConfig,
  selectedGateway,
  onSelectGateway,
  payableAmount,
  referenceCode,
  copiedNumber,
  copiedBankAcc,
  copiedRef,
  onCopyNumber,
  onCopyBankAccount,
  onCopyReference,
}: GatewaySelectorSectionProps) {
  const currentGatewayMeta = GATEWAY_METAS[selectedGateway] || GATEWAY_METAS.bkash
  const isBank = isBankGateway(selectedGateway)
  const bankCfg = gatewaysConfig.bank || DEFAULT_GATEWAYS_CONFIG.bank
  const mobileCfg = isBank
    ? null
    : getMobileGatewayConfig(gatewaysConfig, selectedGateway) || DEFAULT_GATEWAYS_CONFIG[selectedGateway]
  const fallbackMobile = isBank ? null : DEFAULT_GATEWAYS_CONFIG[selectedGateway]

  const recipientNumber =
    mobileCfg?.number?.trim() || fallbackMobile?.number || '01700-123456'
  const mobileType = mobileCfg?.type || fallbackMobile?.type || 'merchant'
  const customInstruction = isBank
    ? isBn ? bankCfg.instructionsBn : bankCfg.instructions
    : isBn ? mobileCfg?.instructionsBn : mobileCfg?.instructions

  const bankName = bankCfg.bankName || DEFAULT_GATEWAYS_CONFIG.bank.bankName
  const bankAccountName = bankCfg.accountName || DEFAULT_GATEWAYS_CONFIG.bank.accountName
  const bankAccountNumber = bankCfg.accountNumber || DEFAULT_GATEWAYS_CONFIG.bank.accountNumber
  const bankBranch = bankCfg.branch || DEFAULT_GATEWAYS_CONFIG.bank.branch
  const bankRouting = bankCfg.routingNumber || DEFAULT_GATEWAYS_CONFIG.bank.routingNumber

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
        <h4 className="text-[0.9375rem] font-semibold text-[var(--text-primary)] m-0 flex items-center gap-2">
          <CreditCard size={16} className="text-[var(--brand)] shrink-0" />
          <span>{isBn ? '২. পেমেন্ট মেথড বা গেটওয়ে বেছে নিন' : '2. Select Bangladeshi Payment Gateway'}</span>
        </h4>
        <span className="text-[0.6875rem] text-[var(--text-muted)]">
          {isBn ? 'বিকাশ, নগদ, রকেট, উপায় বা ব্যাংক ট্রান্সফার' : 'bKash, Nagad, Rocket, Upay or Bank'}
        </span>
      </div>

      {/* Payment Method Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {GATEWAY_KEYS.map((gKey) => {
          const meta = GATEWAY_METAS[gKey]
          const isSelected = selectedGateway === gKey
          const isActive = isGatewayEnabled(gatewaysConfig, gKey)

          return (
            <button
              type="button"
              key={gKey}
              onClick={() => onSelectGateway(gKey)}
              aria-pressed={isSelected}
              className={`p-3.5 rounded-xl border transition-[border-color,box-shadow,background-color] cursor-pointer relative flex flex-col items-center text-center group ${
                isSelected
                  ? 'bg-[var(--surface)] shadow-sm'
                  : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--bg-secondary)]'
              }`}
              style={
                isSelected
                  ? {
                      borderColor: meta.color,
                      boxShadow: `0 0 0 1px ${meta.color}`,
                    }
                  : undefined
              }
            >
              <div className="w-16 h-10 rounded-lg bg-white border border-black/10 flex items-center justify-center mb-2.5 px-2 py-1.5 shadow-xs overflow-hidden transition-transform group-hover:scale-105">
                <PaymentMethodLogo method={gKey} size={24} variant="raw" />
              </div>
              <div className="font-semibold text-[0.875rem] text-[var(--text-primary)] leading-tight">
                {isBn ? meta.nameBn : meta.name}
              </div>
              <div className="text-[0.625rem] text-[var(--text-muted)] mt-0.5 font-medium">
                {meta.tag}
              </div>
              {!isActive && (
                <span className="mt-1.5 px-2 py-0.5 rounded-full text-[0.625rem] bg-gray-500/10 text-[var(--text-muted)] border border-[var(--border)] font-medium">
                  {isBn ? 'অফলাইন' : 'Offline'}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Super Admin Official Gateway Account Details Box */}
      <div className="p-5 sm:p-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-xs">
        <div className="flex items-start justify-between gap-4 mb-5 flex-wrap">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-16 h-10 rounded-xl bg-white border border-black/10 flex items-center justify-center shadow-xs px-2 py-1.5 overflow-hidden shrink-0">
              <PaymentMethodLogo method={selectedGateway} size={26} variant="raw" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-[1rem] font-semibold text-[var(--text-primary)] m-0">
                  {isBn
                    ? `সুপার অ্যাডমিন অফিশিয়াল ${currentGatewayMeta.nameBn} অ্যাকাউন্ট`
                    : `Super Admin Official ${currentGatewayMeta.name} Account`}
                </h4>
                {!isBank && (
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[0.6875rem] font-semibold capitalize"
                    style={{
                      background: currentGatewayMeta.bgLight,
                      color: currentGatewayMeta.color,
                    }}
                  >
                    {mobileType}
                  </span>
                )}
              </div>
              <p className="text-[0.75rem] text-[var(--text-muted)] mt-1 mb-0">
                {isBn
                  ? 'নির্ধারিত অ্যাকাউন্টে ফি পাঠিয়ে নিচের ফর্মে ট্রানজেকশন রেফারেন্স প্রদান করুন।'
                  : 'Send package fee to this account and submit the transaction reference below.'}
              </p>
            </div>
          </div>

          {/* Mobile Recipient Account Copy Box */}
          {!isBank && (
            <div className="flex items-center gap-2">
              <div className="px-4 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] flex items-center gap-3 shadow-xs">
                <div>
                  <div className="text-[0.625rem] text-[var(--text-muted)] font-medium">
                    {isBn ? 'প্রাপক অ্যাকাউন্ট' : 'Recipient Account'}
                  </div>
                  <span
                    className="text-[1rem] font-mono font-semibold tracking-wide tabular-nums"
                    style={{ color: currentGatewayMeta.color }}
                  >
                    {recipientNumber}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onCopyNumber(recipientNumber.replace(/\D/g, ''))}
                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--border)] transition-colors border-none bg-transparent cursor-pointer"
                  style={{ color: currentGatewayMeta.color }}
                  title={isBn ? 'নম্বর কপি করুন' : 'Copy Number'}
                  aria-label={isBn ? 'নম্বর কপি করুন' : 'Copy Number'}
                >
                  {copiedNumber ? <Check size={16} className="text-emerald-500" /> : <Copy size={16} />}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bank Details Card */}
        {isBank && (
          <div className="mb-4 p-4 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-[0.75rem]">
            <div>
              <span className="text-[var(--text-muted)] block text-[0.6875rem]">{isBn ? 'ব্যাংকের নাম' : 'Bank Name'}</span>
              <strong className="text-[var(--text-primary)] font-semibold text-[0.8125rem]">{bankName}</strong>
            </div>
            <div>
              <span className="text-[var(--text-muted)] block text-[0.6875rem]">{isBn ? 'হিসাবের নাম' : 'Account Name'}</span>
              <strong className="text-[var(--text-primary)] font-semibold text-[0.8125rem]">{bankAccountName}</strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[var(--text-muted)] block text-[0.6875rem]">{isBn ? 'অ্যাকাউন্ট নম্বর' : 'Account Number'}</span>
                <strong className="text-[var(--brand)] font-mono font-semibold text-[0.875rem] tabular-nums">
                  {bankAccountNumber}
                </strong>
              </div>
              <button
                type="button"
                onClick={() => onCopyBankAccount(bankAccountNumber)}
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--brand)] hover:bg-[var(--bg-primary)] transition-colors border-none bg-transparent cursor-pointer shrink-0"
                title={isBn ? 'অ্যাকাউন্ট নম্বর কপি করুন' : 'Copy Account Number'}
                aria-label={isBn ? 'অ্যাকাউন্ট নম্বর কপি করুন' : 'Copy Account Number'}
              >
                {copiedBankAcc ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
              </button>
            </div>
            <div>
              <span className="text-[var(--text-muted)] block text-[0.6875rem]">{isBn ? 'শাখা' : 'Branch'}</span>
              <span className="text-[var(--text-primary)]">{bankBranch}</span>
            </div>
            <div>
              <span className="text-[var(--text-muted)] block text-[0.6875rem]">{isBn ? 'রাউটিং নম্বর' : 'Routing Number'}</span>
              <span className="text-[var(--text-primary)] font-mono tabular-nums">{bankRouting || '—'}</span>
            </div>
          </div>
        )}

        {/* Payment Steps / Instructions */}
        <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-[0.75rem] space-y-2.5">
          <div className="font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <HelpCircle size={15} className="text-[var(--brand)] shrink-0" />
            <span>{isBn ? `${currentGatewayMeta.nameBn} পেমেন্টের নিয়মাবলী:` : `How to Pay via ${currentGatewayMeta.name}:`}</span>
          </div>
          {customInstruction && (
            <p className="text-[0.75rem] text-[var(--text-secondary)] m-0 leading-relaxed">
              {customInstruction}
            </p>
          )}
          <ol className="list-decimal pl-5 space-y-1.5 text-[var(--text-secondary)] m-0 leading-relaxed">
            {!isBank ? (
              <>
                <li>
                  {isBn
                    ? `${currentGatewayMeta.nameBn} অ্যাপ অথবা USSD কোড ডায়াল করে '${mobileType === 'merchant' ? 'Payment' : 'Send Money'}' অপশন বেছে নিন।`
                    : `Open ${currentGatewayMeta.name} App or dial USSD and select '${mobileType === 'merchant' ? 'Payment' : 'Send Money'}'.`}
                </li>
                <li>
                  {isBn ? 'প্রাপক অ্যাকাউন্ট নম্বর দিন: ' : 'Enter Recipient Number: '}
                  <strong className="font-mono tabular-nums" style={{ color: currentGatewayMeta.color }}>
                    {recipientNumber}
                  </strong>
                </li>
              </>
            ) : (
              <li>
                {isBn
                  ? 'NPSB, BEFTN, বা সরাসরি ব্যাংক শাখায় উক্ত ব্যাংক অ্যাকাউন্টে মোট পরিমাণ জমা দিন।'
                  : 'Transfer via NPSB, BEFTN, or deposit directly to the above bank account.'}
              </li>
            )}

            <li>
              {isBn ? 'টাকার পরিমাণ দিন: ' : 'Enter Amount: '}
              <strong className="tabular-nums text-[var(--text-primary)]">
                ৳{payableAmount.toLocaleString()} BDT
              </strong>
            </li>

            <li>
              <span className="inline-flex items-center gap-1.5 flex-wrap">
                <span>
                  {isBn ? 'রেফারেন্স কোডে আপনার প্রতিষ্ঠান কোড দিন: ' : 'Enter Reference Code: '}
                  <strong className="text-[var(--brand)] font-mono">{referenceCode}</strong>
                </span>
                <button
                  type="button"
                  onClick={onCopyReference}
                  className="px-2 py-0.5 rounded text-[0.625rem] font-medium bg-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--brand)] hover:text-white transition-colors border-none cursor-pointer"
                >
                  {copiedRef ? (isBn ? 'কপি হয়েছে' : 'Copied!') : (isBn ? 'কপি' : 'Copy')}
                </button>
              </span>
            </li>

            <li>
              {isBn
                ? 'লেনদেন সফল হলে ট্রানজেকশন আইডি (TrxID) বা ব্যাংক স্লিপ নম্বর সংরক্ষণ করুন এবং নিচের ভেরিফিকেশন ফর্মে জমা দিন।'
                : 'Once payment completes, save the Transaction ID (TrxID) and submit it in the form below.'}
            </li>
          </ol>
        </div>
      </div>
    </div>
  )
})
