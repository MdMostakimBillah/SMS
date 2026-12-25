import React, { useState, useEffect, useMemo } from 'react'
import { Clock, CreditCard, Sparkles } from 'lucide-react'
import { SettingsPanel } from '../components/SettingsPanel'
import { useAuth } from '@/contexts/AuthContext'
import { useSuperAdminStore } from '@/store/superAdminStore'
import { useClassStore } from '@/store/classStore'
import { resolveInstitutionRecord } from '@/lib/institutionResolver'
import {
  useInstitutionPaymentStore,
  type PaymentMethodType,
  DEFAULT_GATEWAYS_CONFIG,
} from '@/store/institutionPaymentStore'
import { PricingPackageCard } from '@/components/shared/PricingPackageCard'
import { DURATION_OPTIONS, GATEWAY_METAS } from '@/lib/paymentGateways'
import { SubscriptionStatusCard } from './subscription/SubscriptionStatusCard'
import { GatewaySelectorSection } from './subscription/GatewaySelectorSection'
import { PaymentSubmissionForm } from './subscription/PaymentSubmissionForm'
import { PaymentHistoryTable } from './subscription/PaymentHistoryTable'

export { GATEWAY_METAS }

interface Props {
  isBn: boolean
  onBack: () => void
  embedded?: boolean
}

export const SubscriptionPaymentPanel: React.FC<Props> = ({ isBn, onBack, embedded = false }) => {
  const { user } = useAuth()
  const institutions = useSuperAdminStore((s) => s.institutions)
  const packages = useSuperAdminStore((s) => s.packages)
  const viewingInstitutionId = useSuperAdminStore((s) => s.viewingInstitutionId)
  const classInstitution = useClassStore((s) => s.institution)

  const activeSlug =
    typeof window !== 'undefined'
      ? sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug') || user?.subdomain
      : user?.subdomain

  const currentSchool = useMemo(
    () =>
      resolveInstitutionRecord({
        institutions,
        user,
        viewingInstitutionId,
        schoolSlug: activeSlug,
        eiin: classInstitution?.eiin,
        fallbackClassInstitution: classInstitution,
      }),
    [institutions, user, viewingInstitutionId, activeSlug, classInstitution]
  )

  const rawGatewaysConfig = useInstitutionPaymentStore((s) => s.gatewaysConfig)
  const gatewaysConfig = rawGatewaysConfig || DEFAULT_GATEWAYS_CONFIG
  const payments = useInstitutionPaymentStore((s) => s.payments)
  const syncFromServer = useInstitutionPaymentStore((s) => s.syncFromServer)
  const submitPayment = useInstitutionPaymentStore((s) => s.submitPayment)

  const currentPkgName = currentSchool?.package?.name || ''

  const [hasManuallySelected, setHasManuallySelected] = useState(false)
  const [selectedPkgName, setSelectedPkgName] = useState<string>(
    currentSchool?.package?.name || 'Standard'
  )
  const [selectedMonths, setSelectedMonths] = useState<number>(1)
  const [selectedGateway, setSelectedGateway] = useState<PaymentMethodType>('bkash')
  const [packageCategory, setPackageCategory] = useState<'all' | 'cloud' | 'self_hosted'>('all')

  useEffect(() => {
    if (currentSchool?.package?.name && !hasManuallySelected) {
      setSelectedPkgName(currentSchool.package.name)
    }
  }, [currentSchool?.package?.name, hasManuallySelected])

  const filteredPackages = useMemo(() => {
    const visible = packages.filter(
      (p) => p.isActive !== false || p.name.toLowerCase() === currentPkgName.toLowerCase()
    )
    if (packageCategory === 'cloud') {
      return visible.filter(
        (p) =>
          !p.hostingType ||
          p.hostingType === 'cloud' ||
          p.hostingType === 'all' ||
          ['Basic', 'Standard', 'Premium', 'Enterprise'].includes(p.name)
      )
    }
    if (packageCategory === 'self_hosted') {
      return visible.filter(
        (p) =>
          p.hostingType === 'local_pc' ||
          p.hostingType === 'personal_vps' ||
          p.hostingType === 'system_only' ||
          ['Local PC Basic', 'Personal VPS Pro', 'System Lifetime License'].includes(p.name)
      )
    }
    return visible
  }, [packages, packageCategory, currentPkgName])

  const [senderNumber, setSenderNumber] = useState('')
  const [trxId, setTrxId] = useState('')
  const [notes, setNotes] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [copiedNumber, setCopiedNumber] = useState(false)
  const [copiedRef, setCopiedRef] = useState(false)
  const [copiedBankAcc, setCopiedBankAcc] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  useEffect(() => {
    void syncFromServer(activeSlug || undefined)
    void useSuperAdminStore.getState().syncPackagesFromServer()
  }, [syncFromServer, activeSlug])

  const myPayments = useMemo(() => {
    return payments.filter(
      (p) =>
        (currentSchool && p.schoolId === currentSchool.id) ||
        (activeSlug && p.schoolSlug === activeSlug) ||
        (currentSchool?.eiin && p.eiin === currentSchool.eiin)
    )
  }, [payments, currentSchool, activeSlug])

  const activePackage = useMemo(() => {
    return (
      packages.find((p) => p.name.toLowerCase() === selectedPkgName.toLowerCase()) ||
      packages[0] || {
        name: 'Standard',
        price: 2200,
        duration: 30,
      }
    )
  }, [packages, selectedPkgName])

  const currentPackageObj = useMemo(() => {
    if (!currentPkgName) return currentSchool?.package || activePackage
    return (
      packages.find((p) => p.name.toLowerCase() === currentPkgName.toLowerCase()) ||
      currentSchool?.package ||
      activePackage
    )
  }, [packages, currentPkgName, currentSchool?.package, activePackage])

  const currentRate = currentPackageObj?.price ?? activePackage.price ?? 1500
  const isCurrentLifetime =
    currentPackageObj?.duration === 0 || currentPackageObj?.hostingType === 'system_only'

  const isSelectedLifetime =
    activePackage.duration === 0 || activePackage.hostingType === 'system_only'

  const durationObj = DURATION_OPTIONS.find((d) => d.months === selectedMonths) || DURATION_OPTIONS[0]
  const baseMonthlyPrice = activePackage.price ?? 1500
  const subtotal = isSelectedLifetime ? baseMonthlyPrice : baseMonthlyPrice * selectedMonths
  const discountAmount = isSelectedLifetime
    ? 0
    : Math.round((subtotal * durationObj.discount) / 100)
  const payableAmount = subtotal - discountAmount

  const expiresAtDate = currentSchool?.expiresAt ? new Date(currentSchool.expiresAt) : null
  const isExpired = expiresAtDate ? expiresAtDate.getTime() < Date.now() : false
  const daysLeft = expiresAtDate
    ? Math.max(0, Math.ceil((expiresAtDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
    : null

  const currentGatewayMeta = GATEWAY_METAS[selectedGateway] || GATEWAY_METAS.bkash
  const referenceCode = currentSchool?.eiin || currentSchool?.slug || 'SCHOOL'

  const handleCopyNumber = (num: string) => {
    navigator.clipboard?.writeText(num)
    setCopiedNumber(true)
    setTimeout(() => setCopiedNumber(false), 2000)
  }

  const handleCopyBankAccount = (acc: string) => {
    navigator.clipboard?.writeText(acc)
    setCopiedBankAcc(true)
    setTimeout(() => setCopiedBankAcc(false), 2000)
  }

  const handleCopyRef = () => {
    navigator.clipboard?.writeText(referenceCode)
    setCopiedRef(true)
    setTimeout(() => setCopiedRef(false), 2000)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setSuccessMsg(null)

    const cleanSender = senderNumber.trim()
    const cleanTrx = trxId.trim().toUpperCase()

    if (!cleanSender) {
      setErrorMsg(
        selectedGateway === 'bank'
          ? isBn ? 'অনুগ্রহ করে প্রেরক ব্যাংক অ্যাকাউন্ট নম্বর বা নাম লিখুন।' : 'Please enter sender bank account number or depositor name.'
          : isBn ? `অনুগ্রহ করে আপনার প্রেরক ${currentGatewayMeta.nameBn} নম্বর প্রদান করুন।` : `Please enter your sender ${currentGatewayMeta.name} number.`
      )
      return
    }

    if (selectedGateway !== 'bank') {
      const cleanDigits = cleanSender.replace(/\D/g, '')
      if (cleanDigits.length < 11 || (!cleanDigits.startsWith('01') && cleanDigits.length !== 12)) {
        setErrorMsg(
          isBn
            ? 'সঠিক বাংলাদেশি মোবাইল ব্যাংকিং নম্বর প্রদান করুন (যেমন: 017xxxxxxxx)।'
            : 'Please enter a valid Bangladeshi mobile banking number.'
        )
        return
      }
    }

    if (!cleanTrx || cleanTrx.length < 6) {
      setErrorMsg(
        isBn
          ? 'সঠিক ট্রানজেকশন আইডি (TrxID) বা ব্যাংক ডিপোজিট স্লিপ নম্বর প্রদান করুন।'
          : 'Please enter a valid Transaction ID (TrxID) or deposit slip reference.'
      )
      return
    }

    setIsSubmitting(true)
    try {
      await submitPayment({
        schoolId: currentSchool?.id || user?.schoolId || 'inst-current',
        schoolName: currentSchool?.name || 'Institution Account',
        schoolSlug: currentSchool?.slug || activeSlug || 'school',
        eiin: currentSchool?.eiin || undefined,
        packageName: activePackage.name,
        packageId: activePackage.id,
        amount: payableAmount,
        months: isSelectedLifetime ? 60 : selectedMonths,
        senderNumber: cleanSender,
        senderBkashNumber: cleanSender,
        trxId: cleanTrx,
        paymentMethod: selectedGateway,
        notes: notes.trim() || undefined,
      })

      setSuccessMsg(
        isBn
          ? `${currentGatewayMeta.nameBn} পেমেন্ট ভেরিফিকেশন সফলভাবে জমা হয়েছে! সুপার অ্যাডমিন যাচাই করে প্যাকেজ আপডেট ও মেয়াদ বৃদ্ধি করবেন।`
          : `${currentGatewayMeta.name} payment verification submitted successfully! Super admin will verify and activate your package.`
      )
      setTrxId('')
      setNotes('')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit payment')
    } finally {
      setIsSubmitting(false)
    }
  }

  const content = (
    <div className="space-y-6">
      <SubscriptionStatusCard
        isBn={isBn}
        schoolName={currentSchool?.name || 'Institution Account'}
        packageName={currentSchool?.package?.name || activePackage.name}
        eiin={currentSchool?.eiin}
        expiresAtDate={expiresAtDate}
        isExpired={isExpired}
        daysLeft={daysLeft}
        currentRate={currentRate}
        isLifetime={isCurrentLifetime}
      />

      {/* 2. Choose Package & Duration */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h4 className="text-[0.9375rem] font-semibold text-[var(--text-primary)] m-0 flex items-center gap-2">
              <CreditCard size={16} className="text-[var(--brand)] shrink-0" />
              <span>{isBn ? '১. প্যাকেজ ও মেয়াদ নির্বাচন করুন' : '1. Choose Package & Duration'}</span>
            </h4>
            <span className="text-[0.6875rem] text-[var(--text-muted)] mt-0.5 block">
              {isBn ? 'আপনার প্রতিষ্ঠানের জন্য উপযুক্ত প্যাকেজ নির্বাচন করুন' : 'Select the best plan for your institution'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {([
              { id: 'all', en: 'All Plans', bn: 'সকল প্যাকেজ' },
              { id: 'cloud', en: 'Cloud Hosted', bn: 'ক্লাউড হোস্টেড' },
              { id: 'self_hosted', en: 'Self-Hosted', bn: 'সেলফ-হোস্টেড / লোকাল' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPackageCategory(tab.id)}
                className={`px-3 py-1 rounded-xl text-[0.6875rem] font-semibold transition-all cursor-pointer border whitespace-nowrap ${
                  packageCategory === tab.id
                    ? 'border-[var(--brand)] bg-[var(--brand)] text-white shadow-xs'
                    : 'border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isBn ? tab.bn : tab.en}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredPackages.map((pkg) => {
            const isSelected = selectedPkgName.toLowerCase() === pkg.name.toLowerCase()
            const isCurrent = currentPkgName.toLowerCase() === pkg.name.toLowerCase()

            return (
              <PricingPackageCard
                key={pkg.id || pkg.name}
                pkg={pkg}
                isBn={isBn}
                mode="institution"
                isCurrent={isCurrent}
                isSelected={isSelected}
                billingMonths={selectedMonths}
                discountPercent={durationObj.discount}
                onSelect={() => {
                  setSelectedPkgName(pkg.name)
                  setHasManuallySelected(true)
                }}
              />
            )
          })}
        </div>

        {/* Duration Selector */}
        <div className="p-4 sm:p-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--brand-light)] text-[var(--brand)] flex items-center justify-center shrink-0">
              {isSelectedLifetime ? <Sparkles size={20} /> : <Clock size={20} />}
            </div>
            <div>
              <h5 className="text-[0.875rem] font-semibold text-[var(--text-primary)] m-0">
                {isSelectedLifetime
                  ? isBn ? 'এককালীন আজীবন লাইসেন্স' : 'One-Time Lifetime License'
                  : isBn ? 'বিলিং চক্র / সময়সীমা নির্বাচন করুন' : 'Select Billing Duration'}
              </h5>
              <p className="text-[0.6875rem] text-[var(--text-muted)] mt-0.5 mb-0">
                {isSelectedLifetime
                  ? isBn
                    ? 'এই প্যাকেজে কোনো মাসিক বা বাৎসরিক নবায়ন ফি নেই'
                    : 'This package requires a single one-time payment with no recurring cycle'
                  : isBn
                  ? 'দীর্ঘমেয়াদে সাবস্ক্রিপশন নিলে সর্বোচ্চ ১৫% পর্যন্ত ডিসকাউন্ট সাশ্রয় করুন'
                  : 'Save up to 15% with longer subscription plans'}
              </p>
            </div>
          </div>

          {isSelectedLifetime ? (
            <div className="px-4 py-2 rounded-xl bg-[var(--brand-light)] text-[var(--brand)] border border-[var(--border)] text-[0.75rem] font-semibold shrink-0">
              {isBn ? 'এককালীন পেমেন্ট — ৳' : 'One-time fee — ৳'}
              {baseMonthlyPrice.toLocaleString()}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0 w-full md:w-auto">
              {DURATION_OPTIONS.map((opt) => {
                const isDurSelected = selectedMonths === opt.months
                return (
                  <button
                    key={opt.months}
                    type="button"
                    onClick={() => setSelectedMonths(opt.months)}
                    className={`px-3.5 py-2.5 rounded-xl text-center border-2 transition-all cursor-pointer flex flex-col items-center justify-center relative ${
                      isDurSelected
                        ? 'border-[var(--brand)] bg-[var(--brand)] text-white font-semibold shadow-sm -translate-y-0.5'
                        : 'border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] hover:border-[var(--brand)] font-semibold'
                    }`}
                  >
                    <span className="text-[0.8125rem] leading-tight">
                      {isBn ? opt.labelBn : opt.labelEn}
                    </span>
                    {opt.discount > 0 ? (
                      <span
                        className={`text-[0.625rem] font-semibold px-1.5 py-0.5 rounded-md mt-1 tabular-nums ${
                          isDurSelected
                            ? 'bg-white/20 text-white'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {opt.discount}% {isBn ? 'ছাড়' : 'off'}
                      </span>
                    ) : (
                      <span
                        className={`text-[0.625rem] font-medium mt-1 ${
                          isDurSelected ? 'text-white/80' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {isBn ? 'রেগুলার' : 'Regular'}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      <GatewaySelectorSection
        isBn={isBn}
        gatewaysConfig={gatewaysConfig}
        selectedGateway={selectedGateway}
        onSelectGateway={setSelectedGateway}
        payableAmount={payableAmount}
        referenceCode={referenceCode}
        copiedNumber={copiedNumber}
        copiedBankAcc={copiedBankAcc}
        copiedRef={copiedRef}
        onCopyNumber={handleCopyNumber}
        onCopyBankAccount={handleCopyBankAccount}
        onCopyReference={handleCopyRef}
      />

      <PaymentSubmissionForm
        isBn={isBn}
        selectedGateway={selectedGateway}
        packageName={activePackage.name}
        selectedMonths={selectedMonths}
        isLifetime={isSelectedLifetime}
        subtotal={subtotal}
        discountAmount={discountAmount}
        payableAmount={payableAmount}
        senderNumber={senderNumber}
        trxId={trxId}
        notes={notes}
        isSubmitting={isSubmitting}
        errorMsg={errorMsg}
        successMsg={successMsg}
        onSenderNumberChange={setSenderNumber}
        onTrxIdChange={setTrxId}
        onNotesChange={setNotes}
        onSubmit={handleSubmit}
      />

      <PaymentHistoryTable isBn={isBn} payments={myPayments} />
    </div>
  )

  if (embedded) return content

  return (
    <SettingsPanel
      title="Subscription & Package Payment"
      titleBn="সাবস্ক্রিপশন ও প্যাকেজ পেমেন্ট"
      isBn={isBn}
      onBack={onBack}
    >
      {content}
    </SettingsPanel>
  )
}
