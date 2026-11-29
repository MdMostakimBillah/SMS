import type {
  BankAccountConfig,
  GatewayAccountConfig,
  PaymentGatewaysConfig,
  PaymentMethodType,
} from '@/lib/api'

export interface DurationOption {
  months: number
  labelEn: string
  labelBn: string
  discount: number
}

export const DURATION_OPTIONS: readonly DurationOption[] = [
  { months: 1, labelEn: '1 Month', labelBn: '১ মাস', discount: 0 },
  { months: 3, labelEn: '3 Months', labelBn: '৩ মাস', discount: 5 },
  { months: 6, labelEn: '6 Months', labelBn: '৬ মাস', discount: 10 },
  { months: 12, labelEn: '1 Year', labelBn: '১ বছর', discount: 15 },
]

export interface GatewayMeta {
  name: string
  nameBn: string
  tag: string
  color: string
  bgLight: string
  textColor: string
  badgeCls: string
  borderActive: string
  iconLabel: string
}

export const GATEWAY_KEYS: readonly PaymentMethodType[] = [
  'bkash',
  'nagad',
  'rocket',
  'upay',
  'bank',
]

export type MobileGatewayKey = Exclude<PaymentMethodType, 'bank'>

export const MFS_GATEWAY_KEYS: readonly MobileGatewayKey[] = [
  'bkash',
  'nagad',
  'rocket',
  'upay',
]

export const GATEWAY_METAS: Record<PaymentMethodType, GatewayMeta> = {
  bkash: {
    name: 'bKash',
    nameBn: 'বিকাশ',
    tag: 'MFS',
    color: '#D12053',
    bgLight: '#D1205315',
    textColor: '#D12053',
    badgeCls: 'bg-[#D12053]/10 text-[#D12053] border border-[#D12053]/30',
    borderActive: 'border-[#D12053]',
    iconLabel: 'bK',
  },
  nagad: {
    name: 'Nagad',
    nameBn: 'নগদ',
    tag: 'MFS',
    color: '#F7941D',
    bgLight: '#F7941D15',
    textColor: '#F7941D',
    badgeCls: 'bg-[#F7941D]/10 text-[#F7941D] border border-[#F7941D]/30',
    borderActive: 'border-[#F7941D]',
    iconLabel: 'নগদ',
  },
  rocket: {
    name: 'Rocket',
    nameBn: 'রকেট',
    tag: 'DBBL MFS',
    color: '#8C3494',
    bgLight: '#8C349415',
    textColor: '#8C3494',
    badgeCls: 'bg-[#8C3494]/10 text-[#8C3494] border border-[#8C3494]/30',
    borderActive: 'border-[#8C3494]',
    iconLabel: 'DBBL',
  },
  upay: {
    name: 'Upay',
    nameBn: 'উপায়',
    tag: 'UCB MFS',
    color: '#005696',
    bgLight: '#00569615',
    textColor: '#005696',
    badgeCls: 'bg-[#005696]/10 text-[#005696] border border-[#005696]/30',
    borderActive: 'border-[#005696]',
    iconLabel: 'upay',
  },
  bank: {
    name: 'Bank Transfer',
    nameBn: 'ব্যাংক ট্রান্সফার',
    tag: 'NPSB / BEFTN',
    color: '#059669',
    bgLight: '#05966915',
    textColor: '#059669',
    badgeCls: 'bg-[#059669]/10 text-[#059669] border border-[#059669]/30',
    borderActive: 'border-[#059669]',
    iconLabel: 'Bank',
  },
}

export const QUICK_REJECT_REASONS: ReadonlyArray<{ en: string; bn: string }> = [
  {
    en: 'Transaction ID not found / invalid',
    bn: 'ট্রানজেকশন আইডি সঠিক নয় বা পাওয়া যায়নি',
  },
  {
    en: 'Insufficient or mismatched payment amount',
    bn: 'পেমেন্টের পরিমাণ প্যাকেজ মূল্যের সাথে মিলছে না',
  },
  {
    en: 'Sender number does not match',
    bn: 'প্রেরক নম্বরটি ম্যাচ করছে না',
  },
  {
    en: 'Duplicate / already verified transaction ID',
    bn: 'এই TrxID ইতোমধ্যে ব্যবহার করা হয়েছে',
  },
]

/** Narrow whether a gateway key refers to the bank wire rail. */
export function isBankGateway(key: PaymentMethodType): key is 'bank' {
  return key === 'bank'
}

/** Retrieve typed mobile MFS gateway settings without unsafe casts. */
export function getMobileGatewayConfig(
  config: PaymentGatewaysConfig,
  key: MobileGatewayKey
): GatewayAccountConfig {
  switch (key) {
    case 'bkash':
      return config.bkash
    case 'nagad':
      return config.nagad
    case 'rocket':
      return config.rocket
    case 'upay':
      return config.upay
  }
}

/** Retrieve typed bank transfer gateway settings. */
export function getBankGatewayConfig(config: PaymentGatewaysConfig): BankAccountConfig {
  return config.bank
}

/** Return true when a given receiving gateway rail is marked active. */
export function isGatewayEnabled(
  config: PaymentGatewaysConfig,
  key: PaymentMethodType
): boolean {
  if (isBankGateway(key)) {
    return config.bank.active !== false
  }
  return getMobileGatewayConfig(config, key).active !== false
}

export interface GatewayAccountSummary {
  primary: string
  secondary: string
  accountType?: 'personal' | 'merchant' | 'agent'
}

/** Extract primary account number and secondary descriptor for summary cards. */
export function getGatewayDisplayAccount(
  config: PaymentGatewaysConfig,
  key: PaymentMethodType
): GatewayAccountSummary {
  if (isBankGateway(key)) {
    return {
      primary: config.bank.accountNumber || '—',
      secondary: config.bank.bankName || 'Bank Account',
    }
  }
  const mobile = getMobileGatewayConfig(config, key)
  return {
    primary: mobile.number || '—',
    secondary: mobile.type === 'merchant' ? 'Merchant' : mobile.type === 'agent' ? 'Agent' : 'Personal',
    accountType: mobile.type,
  }
}

/** Compute the extended subscription expiry date from either now or current future expiry. */
export function computeSubscriptionExpiry(
  currentExpiresAt: string | null | undefined,
  months: number
): Date {
  const safeMonths = Math.max(1, Math.floor(months || 1))
  const parsed = currentExpiresAt ? new Date(currentExpiresAt) : new Date()
  const now = new Date()
  const baseDate = !Number.isNaN(parsed.getTime()) && parsed > now ? parsed : now
  const next = new Date(baseDate)
  next.setMonth(next.getMonth() + safeMonths)
  return next
}

/** Format BDT amount consistently with tabular-ready grouping. */
export function formatCurrencyBdt(amount: number): string {
  return `৳${Number(amount || 0).toLocaleString()}`
}
