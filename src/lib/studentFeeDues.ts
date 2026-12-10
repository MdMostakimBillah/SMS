import { isMatchingSession, isStudentInClass } from '@/lib/classStudentCount'
import { matchesFeeType, parseSessionYears } from '@/lib/feeStatus'
import type { StudentAdmission } from '@/pages/students/admission/types'
import type { ClassInfo } from '@/store/classStore'
import type { FeePayment, FeeStructure, FeeWaiver } from '@/store/feeStore'

export const FEE_MONTH_SHORT_EN = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const

export const FEE_MONTH_BN = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
] as const

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯']

function toBnDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => BN_DIGITS[Number(d)] || d)
}

export function formatMonthLabel(year: number, monthIdx: number, isBn: boolean): string {
  const m = ((monthIdx % 12) + 12) % 12
  return isBn ? `${FEE_MONTH_BN[m]} ${toBnDigits(year)}` : `${FEE_MONTH_SHORT_EN[m]} ${year}`
}

function formatMonthEndDate(year: number, monthIdx: number, isBn: boolean): string {
  const lastDay = new Date(year, monthIdx + 1, 0).getDate()
  const dd = String(lastDay).padStart(2, '0')
  const mm = String(monthIdx + 1).padStart(2, '0')
  return isBn ? toBnDigits(`${dd}/${mm}/${year}`) : `${year}-${mm}-${dd}`
}

function feeMatchesClass(feeClass: string | undefined, studentClass: string | undefined, classes: ClassInfo[]): boolean {
  if (!feeClass) return true
  if (!studentClass) return false
  const fTrim = feeClass.trim()
  const sTrim = studentClass.trim()
  if (fTrim.toLowerCase() === sTrim.toLowerCase()) return true

  const clsMatch = classes.find(
    (c) => isStudentInClass({ class: fTrim }, c) && isStudentInClass({ class: sTrim }, c)
  )
  if (clsMatch) return true

  // Fallback for "Class 5" vs "5" when classStore isn't populated
  const fNum = fTrim.match(/(\d+)/)?.[1]
  const sNum = sTrim.match(/(\d+)/)?.[1]
  if (fNum && sNum && Number(fNum) === Number(sNum)) return true

  return false
}

function feeMatchesSection(feeSection: string | undefined, studentSection: string | undefined): boolean {
  if (!feeSection) return true
  if (!studentSection) return false
  const fs = feeSection.trim().toLowerCase().replace(/^section\s*/i, '')
  const ss = studentSection.trim().toLowerCase().replace(/^section\s*/i, '')
  return fs === ss
}

function buildYearMonthRange(
  startYear: number,
  startMonth: number,
  endYear: number,
  endMonth: number
): Array<{ year: number; monthIdx: number; monthKey: string }> {
  const out: Array<{ year: number; monthIdx: number; monthKey: string }> = []
  const startTotal = startYear * 12 + startMonth
  const endTotal = endYear * 12 + endMonth
  if (endTotal < startTotal) return out
  // Cap at 36 months defensively to avoid runaway loops on bad dates
  const maxMonths = Math.min(endTotal - startTotal + 1, 36)
  for (let i = 0; i < maxMonths; i++) {
    const total = startTotal + i
    const year = Math.floor(total / 12)
    const monthIdx = total % 12
    const monthKey = `${year}-${String(monthIdx + 1).padStart(2, '0')}`
    out.push({ year, monthIdx, monthKey })
  }
  return out
}

export interface StudentFeeDueSummary {
  studentId: string
  totalFee: number
  paidAmount: number
  receivedAmount?: number
  discountAmount: number
  waivedAmount: number
  dueAmount: number
  fine: number
  hasDue: boolean
  feeNamesText: string
  monthText: string
  dueDateText: string
  currentMonthLabel: string
  receiptNo: string
  paymentDate: string
}

export interface ComputeStudentFeeDuesOptions {
  structures: FeeStructure[]
  payments: FeePayment[]
  waivers: FeeWaiver[]
  classes: ClassInfo[]
  currentSession?: string
  isBn?: boolean
  now?: Date
}

/**
 * Computes per-student fee totals, payments, waivers, and outstanding dues
 * up through and including the current month for automated fee/due templates.
 */
export function computeStudentFeeDueSummary(
  student: StudentAdmission,
  options: ComputeStudentFeeDuesOptions
): StudentFeeDueSummary {
  const { structures, payments, waivers, classes, currentSession, isBn = false, now = new Date() } = options

  const curYear = now.getFullYear()
  const curMonthIdx = now.getMonth()
  const currentMonthLabel = formatMonthLabel(curYear, curMonthIdx, isBn)
  const dueDateText = formatMonthEndDate(curYear, curMonthIdx, isBn)

  const effectiveSession = student.academicYear || currentSession || String(curYear)
  const sessionYears = parseSessionYears(effectiveSession)
  const sessionStartYear = sessionYears[0] ?? curYear
  const sessionMaxYear = sessionYears[sessionYears.length - 1] ?? curYear

  let endYear = curYear
  let endMonth = curMonthIdx
  if (sessionYears.length > 0 && sessionMaxYear < curYear) {
    endYear = sessionMaxYear
    endMonth = 11
  }

  let startYear = sessionYears.includes(curYear) ? curYear : sessionStartYear
  let startMonth = 0
  if (student.billingDate) {
    const bd = new Date(student.billingDate)
    if (!isNaN(bd.getTime())) {
      startYear = bd.getFullYear()
      startMonth = bd.getMonth()
    }
  }

  const billedMonths = buildYearMonthRange(startYear, startMonth, endYear, endMonth)

  const studentStructures = structures.filter((fee) => {
    if (!fee.isActive) return false
    if (fee.studentId && fee.studentId !== student.id) return false
    if (fee.academicYear && effectiveSession && !isMatchingSession(fee.academicYear, effectiveSession)) return false
    if (!feeMatchesClass(fee.class, student.class, classes)) return false
    if (!feeMatchesSection(fee.section, student.section)) return false
    return true
  })

  const studentPayments = payments.filter((p) => p.studentId === student.id)
  const studentWaivers = waivers.filter((w) => w.studentId === student.id)

  let totalFee = 0
  let paidAmount = 0
  let discountAmount = 0
  let waivedAmount = 0
  let dueAmount = 0

  const unpaidFeeNames: string[] = []
  const allFeeNames: string[] = []
  const unpaidMonthSet = new Map<string, string>()

  for (const fee of studentStructures) {
    const feeLabel = isBn ? fee.nameBn || fee.name : fee.name || fee.nameBn
    if (feeLabel && !allFeeNames.includes(feeLabel)) allFeeNames.push(feeLabel)

    const feePayments = studentPayments.filter((p) => p.feeStructureId === fee.id)
    const feeWaivers = studentWaivers.filter((w) => w.feeStructureId === fee.id)
    const isYearly = matchesFeeType(fee, 'yearly')

    if (fee.type === 'onetime' || isYearly) {
      const paid = feePayments.reduce((sum, p) => sum + p.amount, 0)
      const discount = feePayments.reduce((sum, p) => sum + (p.discount || 0), 0)
      const waived = feeWaivers.reduce((sum, w) => sum + w.amount, 0)
      const due = Math.max(0, fee.amount - paid - discount - Math.min(waived, fee.amount))

      totalFee += fee.amount
      paidAmount += paid
      discountAmount += discount
      waivedAmount += waived
      dueAmount += due

      if (due > 0 && feeLabel && !unpaidFeeNames.includes(feeLabel)) {
        unpaidFeeNames.push(feeLabel)
      }
      continue
    }

    // Monthly fee: iterate from billing start through endMonth (current month included)
    let hasMonthlyDue = false
    for (const slot of billedMonths) {
      if (fee.applicableMonths && fee.applicableMonths.length > 0 && !fee.applicableMonths.includes(slot.monthIdx)) {
        continue
      }

      const monthPayments = feePayments.filter((p) => {
        if (p.forMonth) return p.forMonth === slot.monthKey
        const d = new Date(p.paidAt)
        return !isNaN(d.getTime()) && d.getFullYear() === slot.year && d.getMonth() === slot.monthIdx
      })
      const mPaid = monthPayments.reduce((sum, p) => sum + p.amount, 0)
      const mDiscount = monthPayments.reduce((sum, p) => sum + (p.discount || 0), 0)

      const monthWaivers = feeWaivers.filter((w) => {
        if (w.forMonth) return w.forMonth === slot.monthKey
        const d = new Date(w.createdAt)
        return !isNaN(d.getTime()) && d.getFullYear() === slot.year && d.getMonth() === slot.monthIdx
      })
      const mWaived = monthWaivers.reduce((sum, w) => sum + w.amount, 0)

      const mDue = Math.max(0, fee.amount - mPaid - mDiscount - Math.min(mWaived, fee.amount))
      totalFee += fee.amount
      paidAmount += mPaid
      discountAmount += mDiscount
      waivedAmount += mWaived
      dueAmount += mDue

      if (mDue > 0) {
        hasMonthlyDue = true
        if (!unpaidMonthSet.has(slot.monthKey)) {
          unpaidMonthSet.set(slot.monthKey, formatMonthLabel(slot.year, slot.monthIdx, isBn))
        }
      }
    }

    if (hasMonthlyDue && feeLabel && !unpaidFeeNames.includes(feeLabel)) {
      unpaidFeeNames.push(feeLabel)
    }
  }

  const latestPayment = [...studentPayments].sort((a, b) =>
    (b.paidAt || b.createdAt || '').localeCompare(a.paidAt || a.createdAt || '')
  )[0]

  const monthLabels = Array.from(unpaidMonthSet.values())
  const monthText = monthLabels.length > 0 ? monthLabels.join(', ') : currentMonthLabel
  const feeNamesText =
    unpaidFeeNames.length > 0
      ? unpaidFeeNames.join(', ')
      : allFeeNames.length > 0
        ? allFeeNames.join(', ')
        : isBn
          ? 'মাসিক ফি'
          : 'Tuition Fee'

  return {
    studentId: student.id,
    totalFee,
    paidAmount: paidAmount + discountAmount,
    discountAmount,
    waivedAmount,
    dueAmount,
    fine: 0,
    hasDue: dueAmount > 0,
    feeNamesText,
    monthText,
    dueDateText,
    currentMonthLabel,
    receiptNo: latestPayment?.receiptNo || '-',
    paymentDate: latestPayment?.paidAt?.split('T')[0] || currentMonthLabel,
  }
}

/**
 * Computes a lookup map of fee due summaries keyed by `student.id`.
 */
export function computeStudentFeeDuesMap(
  students: StudentAdmission[],
  options: ComputeStudentFeeDuesOptions
): Record<string, StudentFeeDueSummary> {
  const map: Record<string, StudentFeeDueSummary> = {}
  for (const st of students) {
    map[st.id] = computeStudentFeeDueSummary(st, options)
  }
  return map
}
