import React from 'react'
import { ArrowRight, Building2, CheckCircle2, ChevronDown } from 'lucide-react'
import type { Institution, InstitutionPackage } from '@/store/superAdminStore'
import { PortalModalShell } from '@/components/shared/PortalModalShell'
import {
  DURATION_OPTIONS,
  computeSubscriptionExpiry,
  formatCurrencyBdt,
} from '@/lib/paymentGateways'

interface DirectPackageUpdateModalProps {
  open: boolean
  isBn: boolean
  institutions: Institution[]
  packages: InstitutionPackage[]
  targetSchoolId: string
  selectedPkgName: string
  monthsToAdd: number
  isSuccess: boolean
  onTargetSchoolChange: (schoolId: string) => void
  onSelectedPkgChange: (pkgName: string) => void
  onMonthsChange: (months: number) => void
  onSubmit: (e: React.FormEvent) => void
  onClose: () => void
}

/**
 * Direct Super Admin modal to adjust an institution's active package and extend subscription expiry.
 */
export const DirectPackageUpdateModal = React.memo(function DirectPackageUpdateModal({
  open,
  isBn,
  institutions,
  packages,
  targetSchoolId,
  selectedPkgName,
  monthsToAdd,
  isSuccess,
  onTargetSchoolChange,
  onSelectedPkgChange,
  onMonthsChange,
  onSubmit,
  onClose,
}: DirectPackageUpdateModalProps) {
  const targetSchool = institutions.find((i) => i.id === targetSchoolId)
  const currentExpiry = targetSchool?.expiresAt
    ? new Date(targetSchool.expiresAt).toLocaleDateString()
    : isBn ? 'নির্ধারিত নেই' : 'Not set'
  const nextExpiry = computeSubscriptionExpiry(targetSchool?.expiresAt, monthsToAdd)

  return (
    <PortalModalShell
      open={open}
      title={isBn ? 'প্রতিষ্ঠানের প্যাকেজ ও মেয়াদ পরিবর্তন' : 'Update Institution Package & Expiry'}
      subtitle={
        isBn
          ? 'পেমেন্ট ছাড়া বা সরাসরি প্রতিষ্ঠানের প্ল্যান ও মেয়াদ হালনাগাদ করুন'
          : 'Directly assign a plan tier and extend subscription duration for an institution'
      }
      icon={<Building2 size={17} className="text-indigo-600 dark:text-indigo-400" />}
      iconBgClass="bg-indigo-500/10 border-indigo-500/20"
      accentColor="#4f46e5"
      titleId="direct-package-modal-title"
      onClose={onClose}
      closeLabel={isBn ? 'বন্ধ করুন' : 'Close dialog'}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {isSuccess && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 text-[0.8125rem] flex items-center gap-2 font-medium">
            <CheckCircle2 size={16} className="shrink-0" />
            <span>
              {isBn
                ? 'Package updated successfully! প্রতিষ্ঠানের প্যাকেজ ও মেয়াদ আপডেট হয়েছে।'
                : 'Package updated successfully!'}
            </span>
          </div>
        )}

        <div>
          <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1.5">
            {isBn ? 'প্রতিষ্ঠান নির্বাচন করুন' : 'Select Institution'}
          </label>
          <div className="relative">
            <select
              value={targetSchoolId}
              onChange={(e) => onTargetSchoolChange(e.target.value)}
              required
              className="w-full h-10 pl-3 pr-9 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-medium appearance-none cursor-pointer outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all"
            >
              {institutions.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.name} ({inst.package?.name || 'Standard'})
                </option>
              ))}
            </select>
            <ChevronDown
              size={15}
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[0.75rem] font-medium text-[var(--text-secondary)] mb-1.5">
            {isBn ? 'টার্গেট প্যাকেজ' : 'Target Package Tier'}
          </label>
          <div className="relative">
            <select
              value={selectedPkgName}
              onChange={(e) => onSelectedPkgChange(e.target.value)}
              required
              className="w-full h-10 pl-3 pr-9 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-medium appearance-none cursor-pointer outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all"
            >
              {packages.map((pkg) => (
                <option key={pkg.id || pkg.name} value={pkg.name}>
                  {isBn ? pkg.nameBn : pkg.name} — {formatCurrencyBdt(pkg.price)}/mo
                </option>
              ))}
            </select>
            <ChevronDown
              size={15}
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[0.75rem] font-medium text-[var(--text-secondary)]">
              {isBn ? 'মেয়াদ বৃদ্ধি (মাস)' : 'Extension Period (Months)'}
            </label>
            <div className="flex items-center gap-1">
              {DURATION_OPTIONS.map((opt) => (
                <button
                  key={opt.months}
                  type="button"
                  onClick={() => onMonthsChange(opt.months)}
                  className={`px-2 py-0.5 rounded-md text-[0.6875rem] font-medium border cursor-pointer tabular-nums transition-colors ${
                    monthsToAdd === opt.months
                      ? 'bg-indigo-500/12 border-indigo-500/40 text-indigo-600 dark:text-indigo-400'
                      : 'bg-[var(--bg-secondary)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.months}m
                </button>
              ))}
            </div>
          </div>
          <input
            type="number"
            min={1}
            max={60}
            step={1}
            value={monthsToAdd}
            onChange={(e) => onMonthsChange(Math.max(1, Number(e.target.value) || 1))}
            required
            className="w-full h-10 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-[0.8125rem] font-semibold tabular-nums outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all"
          />
        </div>

        {targetSchool && (
          <div className="p-3.5 rounded-xl bg-indigo-500/6 border border-indigo-500/20 flex items-center justify-between gap-3 text-[0.75rem]">
            <div>
              <span className="text-[var(--text-muted)] block">
                {isBn ? 'বর্তমান মেয়াদ' : 'Current expiry'}
              </span>
              <span className="font-medium text-[var(--text-primary)] tabular-nums mt-0.5 block">
                {targetSchool.package?.name || 'Standard'} • {currentExpiry}
              </span>
            </div>
            <ArrowRight size={15} className="text-indigo-600/60 dark:text-indigo-400/60 shrink-0" />
            <div className="text-right">
              <span className="text-indigo-600 dark:text-indigo-400 block font-medium">
                {isBn ? 'আপডেটকৃত মেয়াদ' : 'Updated expiry'}
              </span>
              <span className="font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums mt-0.5 block">
                {selectedPkgName || targetSchool.package?.name} • {nextExpiry.toLocaleDateString()}
              </span>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2.5 pt-3.5 border-t border-[var(--border)]">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-[var(--border)] bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[0.8125rem] font-medium cursor-pointer hover:bg-[var(--bg-secondary)] transition-colors"
          >
            {isBn ? 'বন্ধ করুন' : 'Cancel'}
          </button>
          <button
            type="submit"
            className="h-9 px-5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white border-none text-[0.8125rem] font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Building2 size={15} />
            {isBn ? 'প্যাকেজ আপডেট করুন' : 'Apply Package Update'}
          </button>
        </div>
      </form>
    </PortalModalShell>
  )
})
