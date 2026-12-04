import type { FeeCategory, FeePayment, FeeStructure, FeeWaiver } from '@/store/feeStore'
import type { ClassInfo } from '@/store/classStore'
import type { StudentAdmission } from '@/pages/students/admission/types'
import { isMatchingSession, isStudentInClass } from '@/lib/classStudentCount'

export type FeePaidStatus = 'paid' | 'due' | 'na'

export interface FeeStatusCategoryCol {
  key: string
  name: string
  nameBn: string
  type: 'monthly' | 'onetime' | 'yearly'
}

export interface StudentFeeStatusRow {
  student: StudentAdmission
  /** Keyed by `FeeStatusCategoryCol.key` — contains only status, never amounts. */
  statuses: Record<string, FeePaidStatus>
  overall: FeePaidStatus
}

export function parseSessionYears(session?: string): number[] {
  if (!session) return []
  const parts = session.trim().split('-')
  const startY = parseInt(parts[0], 10)
  if (isNaN(startY)) return []
  if (parts.length > 1) {
    let endPart = parts[1].trim()
    if (endPart.length === 2) {
      endPart = `${String(startY).slice(0, 2)}${endPart}`
    }
    const endY = parseInt(endPart, 10)
    if (!isNaN(endY) && endY >= startY) {
      const yrs: number[] = []
      for (let y = startY; y <= endY; y++) yrs.push(y)
      return yrs
    }
  }
  return [startY]
}

export function paymentMatchesMonth(
  p: FeePayment,
  m: number,
  sessionYears: number[],
  dateFrom?: string,
  dateTo?: string
): boolean {
  if (dateFrom || dateTo) {
    const paidDate = (p.paidAt || '').split('T')[0]
    if (dateFrom && paidDate && paidDate < dateFrom) return false
    if (dateTo && paidDate && paidDate > dateTo) return false
  }

  if (p.forMonth) {
    const [yrStr, moStr] = p.forMonth.split('-')
    const mo = parseInt(moStr, 10)
    const yr = parseInt(yrStr, 10)
    if (isNaN(mo) || mo - 1 !== m) return false
    if (sessionYears.length > 0 && !isNaN(yr) && !sessionYears.includes(yr)) return false
    return true
  }

  const d = new Date(p.paidAt)
  if (isNaN(d.getTime())) return false
  if (d.getMonth() !== m) return false
  if (sessionYears.length > 0 && !sessionYears.includes(d.getFullYear())) return false
  return true
}

export function waiverMatchesMonth(
  w: FeeWaiver,
  m: number,
  sessionYears: number[]
): boolean {
  if (w.forMonth) {
    const [yrStr, moStr] = w.forMonth.split('-')
    const mo = parseInt(moStr, 10)
    const yr = parseInt(yrStr, 10)
    if (isNaN(mo) || mo - 1 !== m) return false
    if (sessionYears.length > 0 && !isNaN(yr) && !sessionYears.includes(yr)) return false
    return true
  }

  const d = new Date(w.createdAt)
  if (isNaN(d.getTime())) return false
  if (d.getMonth() !== m) return false
  if (sessionYears.length > 0 && !sessionYears.includes(d.getFullYear())) return false
  return true
}

export function matchesFeeType(fee: FeeStructure, typeFilter: string): boolean {
  if (!typeFilter) return true
  if (typeFilter === 'monthly') return fee.type === 'monthly'
  const isYearlyLabel =
    (fee.type as string) === 'yearly' ||
    (fee.type === 'onetime' &&
      (fee.name.toLowerCase().includes('year') ||
        fee.name.toLowerCase().includes('annual') ||
        fee.name.toLowerCase().includes('session') ||
        fee.nameBn.includes('বাৎসরিক') ||
        fee.nameBn.includes('বার্ষিক') ||
        fee.nameBn.includes('সেশন')))
  if (typeFilter === 'yearly') return isYearlyLabel
  if (typeFilter === 'onetime') return fee.type === 'onetime' && !isYearlyLabel
  return fee.type === typeFilter
}

function feeMatchesStudentClass(
  feeClass: string | undefined,
  studentClass: string | undefined,
  classes: ClassInfo[]
): boolean {
  if (!feeClass) return true
  if (!studentClass) return false
  if (feeClass.trim().toLowerCase() === studentClass.trim().toLowerCase()) return true
  const matchedCls = classes.find(
    (c) =>
      isStudentInClass({ class: feeClass }, c) && isStudentInClass({ class: studentClass }, c)
  )
  return Boolean(matchedCls)
}

function feeMatchesStudentSection(
  feeSection: string | undefined,
  studentSection: string | undefined
): boolean {
  if (!feeSection) return true
  if (!studentSection) return false
  const fs = feeSection.trim().toLowerCase().replace(/^section\s*/i, '')
  const ss = studentSection.trim().toLowerCase().replace(/^section\s*/i, '')
  return fs === ss
}

function isStructurePaidForStudent(
  fee: FeeStructure,
  student: StudentAdmission,
  feePayments: FeePayment[],
  feeWaivers: FeeWaiver[],
  selectedMonth: number,
  sessionYears: number[]
): FeePaidStatus {
  if (fee.type !== 'monthly' || matchesFeeType(fee, 'yearly')) {
    const filteredPayments = feePayments.filter((p) => {
      if (sessionYears.length > 0) {
        const d = new Date(p.paidAt)
        if (!isNaN(d.getTime()) && !sessionYears.includes(d.getFullYear())) return false
      }
      return true
    })
    const paid = filteredPayments.reduce((sum, p) => sum + p.amount, 0)
    const discount = filteredPayments.reduce((sum, p) => sum + (p.discount || 0), 0)
    const filteredWaivers = feeWaivers.filter((w) => {
      if (sessionYears.length > 0) {
        const d = new Date(w.createdAt)
        if (!isNaN(d.getTime()) && !sessionYears.includes(d.getFullYear())) return false
      }
      return true
    })
    const waived = filteredWaivers.reduce((sum, w) => sum + w.amount, 0)
    return fee.amount - paid - discount - waived <= 0 ? 'paid' : 'due'
  }

  // Monthly structure
  if (student.billingDate) {
    const bd = new Date(student.billingDate)
    if (!isNaN(bd.getTime()) && sessionYears.length > 0) {
      const billingYear = bd.getFullYear()
      const billingMonth = bd.getMonth()
      if (
        sessionYears[0] < billingYear ||
        (sessionYears[0] === billingYear && selectedMonth < billingMonth)
      ) {
        return 'paid'
      }
    }
  }

  if (fee.applicableMonths && fee.applicableMonths.length > 0 && !fee.applicableMonths.includes(selectedMonth)) {
    return 'na'
  }

  const monthPayments = feePayments.filter((p) => paymentMatchesMonth(p, selectedMonth, sessionYears))
  const paid = monthPayments.reduce((sum, p) => sum + p.amount, 0)
  const discount = monthPayments.reduce((sum, p) => sum + (p.discount || 0), 0)
  const monthWaivers = feeWaivers.filter((w) => waiverMatchesMonth(w, selectedMonth, sessionYears))
  const waived = monthWaivers.reduce((sum, w) => sum + w.amount, 0)
  return fee.amount - paid - discount - waived <= 0 ? 'paid' : 'due'
}

/**
 * Computes Paid/Due status per student across every fee category without exposing any monetary amounts.
 */
export function computeCategoryFeeStatuses(params: {
  students: StudentAdmission[]
  categories: FeeCategory[]
  structures: FeeStructure[]
  payments: FeePayment[]
  waivers: FeeWaiver[]
  classes: ClassInfo[]
  session?: string
  selectedMonth: number
  feeTypeFilter?: 'monthly' | 'onetime' | 'yearly' | ''
  categoryFilter?: string
}): { feeCategories: FeeStatusCategoryCol[]; rows: StudentFeeStatusRow[] } {
  const {
    students,
    categories,
    structures,
    payments,
    waivers,
    classes,
    session = '',
    selectedMonth,
    feeTypeFilter = '',
    categoryFilter = '',
  } = params

  const sessionYears = parseSessionYears(session)

  const categoryById = new Map<string, FeeCategory>()
  for (const cat of categories) {
    categoryById.set(cat.id, cat)
  }

  const activeStructures = structures.filter((s) => {
    if (!s.isActive) return false
    if (session && s.academicYear && !isMatchingSession(s.academicYear, session)) return false
    if (feeTypeFilter && !matchesFeeType(s, feeTypeFilter)) return false
    return true
  })

  // Resolve canonical category key & label for each structure
  const getCategoryMeta = (s: FeeStructure): FeeStatusCategoryCol => {
    const linkedCat = s.categoryId ? categoryById.get(s.categoryId) : undefined
    const name = (linkedCat?.name || s.name || '').trim()
    const nameBn = (linkedCat?.nameBn || s.nameBn || name).trim()
    const key = linkedCat?.id || name.toLowerCase()
    const type: 'monthly' | 'onetime' | 'yearly' =
      s.type === 'monthly' ? 'monthly' : matchesFeeType(s, 'yearly') ? 'yearly' : 'onetime'
    return { key, name, nameBn, type }
  }

  // Only include categories that apply to at least one student in scope (or all active categories if no students yet)
  const categoryMap = new Map<string, FeeStatusCategoryCol>()
  const structuresByCat = new Map<string, FeeStructure[]>()

  for (const s of activeStructures) {
    const appliesToAnyStudent =
      students.length === 0 ||
      students.some(
        (st) =>
          feeMatchesStudentClass(s.class, st.class, classes) &&
          feeMatchesStudentSection(s.section, st.section) &&
          (!s.studentId || s.studentId === st.id)
      )
    if (!appliesToAnyStudent) continue

    const meta = getCategoryMeta(s)
    if (categoryFilter && meta.key !== categoryFilter && meta.name !== categoryFilter) continue
    if (!categoryMap.has(meta.key)) {
      categoryMap.set(meta.key, meta)
    }
    const arr = structuresByCat.get(meta.key)
    if (arr) arr.push(s)
    else structuresByCat.set(meta.key, [s])
  }

  // Also include active categories explicitly defined in FeeCategory list when no filter hides them
  for (const cat of categories) {
    if (!cat.isActive) continue
    if (feeTypeFilter && cat.type !== feeTypeFilter) continue
    if (categoryFilter && cat.id !== categoryFilter && cat.name !== categoryFilter) continue
    if (!categoryMap.has(cat.id) && structuresByCat.size === 0) {
      categoryMap.set(cat.id, {
        key: cat.id,
        name: cat.name,
        nameBn: cat.nameBn || cat.name,
        type: cat.type,
      })
    }
  }

  const feeCategories = Array.from(categoryMap.values())

  const paymentsByKey = new Map<string, FeePayment[]>()
  for (const p of payments) {
    const key = `${p.studentId}|${p.feeStructureId}`
    const arr = paymentsByKey.get(key)
    if (arr) arr.push(p)
    else paymentsByKey.set(key, [p])
  }

  const waiversByKey = new Map<string, FeeWaiver[]>()
  for (const w of waivers) {
    const key = `${w.studentId}|${w.feeStructureId}`
    const arr = waiversByKey.get(key)
    if (arr) arr.push(w)
    else waiversByKey.set(key, [w])
  }

  const rows: StudentFeeStatusRow[] = students.map((student) => {
    const statuses: Record<string, FeePaidStatus> = {}
    let hasAnyApplicable = false
    let hasAnyDue = false

    for (const cat of feeCategories) {
      const catStructures = (structuresByCat.get(cat.key) || []).filter(
        (fee) =>
          feeMatchesStudentClass(fee.class, student.class, classes) &&
          feeMatchesStudentSection(fee.section, student.section) &&
          (!fee.studentId || fee.studentId === student.id)
      )

      if (catStructures.length === 0) {
        statuses[cat.key] = 'na'
        continue
      }

      let catStatus: FeePaidStatus = 'na'
      for (const fee of catStructures) {
        const feePayments = paymentsByKey.get(`${student.id}|${fee.id}`) || []
        const feeWaivers = waiversByKey.get(`${student.id}|${fee.id}`) || []
        const st = isStructurePaidForStudent(
          fee,
          student,
          feePayments,
          feeWaivers,
          selectedMonth,
          sessionYears
        )
        if (st === 'due') {
          catStatus = 'due'
          break
        }
        if (st === 'paid') {
          catStatus = 'paid'
        }
      }

      statuses[cat.key] = catStatus
      if (catStatus !== 'na') {
        hasAnyApplicable = true
        if (catStatus === 'due') hasAnyDue = true
      }
    }

    const overall: FeePaidStatus = !hasAnyApplicable ? 'na' : hasAnyDue ? 'due' : 'paid'
    return { student, statuses, overall }
  })

  return { feeCategories, rows }
}
