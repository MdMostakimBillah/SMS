import type { StudentAdmission } from '@/store/admissionStore'
import type { Teacher, Department, Subject } from '@/pages/teachers/types'
import type { ClassInfo } from '@/store/classStore'
import type { DayAttendance } from '@/store/attendanceStore'
import type { FeePayment, FeeStructure } from '@/store/feeStore'
import type { ExpenseEntry, ExpenseCategory } from '@/store/expenseStore'
import type { StoreSale } from '@/store/storeStore'
import type { OthersIncomeAssignment, OthersIncomeCategory } from '@/store/othersIncomeStore'
import type { ExamConfig, StudentMark, SubjectMarkConfig } from '@/store/examStore'
import { computeGrade, GRADE_SCALE, getGradeColor } from '@/lib/grades'
import { extractClassNumber } from '@/store/classStore'
import type {
  DatePreset,
  MonthlyCashflowPoint,
  ClassEnrollmentPoint,
  AttendanceTrendPoint,
  ClassAttendanceRow,
  GradeDistributionPoint,
  SubjectPerformanceRow,
  CategoryBreakdownPoint,
} from '../types'

const CHART_PALETTE = ['#6366f1', '#14b8a6', '#22c55e', '#f59e0b', '#a855f7', '#ec4899', '#3b82f6']

export function resolveDateRange(preset: DatePreset, now = new Date()): { from: string; to: string } {
  const to = now.toISOString().split('T')[0]
  const start = new Date(now)
  if (preset === '7d') {
    start.setDate(start.getDate() - 6)
  } else if (preset === '30d') {
    start.setDate(start.getDate() - 29)
  } else if (preset === 'month') {
    start.setDate(1)
  } else {
    start.setMonth(0, 1)
  }
  return { from: start.toISOString().split('T')[0], to }
}

export function isStudentActive(s: StudentAdmission): boolean {
  return s.status === 'approved' && s.active !== false
}

export function matchesClassFilter(studentClass: string, selectedClass: string): boolean {
  if (!selectedClass || selectedClass === 'all') return true
  if (studentClass === selectedClass) return true
  const sNum = extractClassNumber(studentClass)
  const cNum = extractClassNumber(selectedClass)
  return Boolean(sNum && cNum && sNum === cNum)
}

export function computeClassEnrollment(
  students: StudentAdmission[],
  classes: ClassInfo[]
): ClassEnrollmentPoint[] {
  const active = students.filter(isStudentActive)
  const map = new Map<string, ClassEnrollmentPoint>()

  classes.forEach((cls) => {
    map.set(cls.name, { name: cls.name, students: 0, male: 0, female: 0 })
  })

  active.forEach((s) => {
    const key = s.class || 'Unassigned'
    const existing = map.get(key) || { name: key, students: 0, male: 0, female: 0 }
    existing.students += 1
    const g = (s.gender || '').toLowerCase()
    if (g === 'male' || g === 'boy' || g === 'ছেলে') existing.male += 1
    else if (g === 'female' || g === 'girl' || g === 'মেয়ে') existing.female += 1
    map.set(key, existing)
  })

  return Array.from(map.values()).filter((p) => p.students > 0 || classes.some((c) => c.name === p.name))
}

export function computeMonthlyCashflow(
  payments: FeePayment[],
  expenses: ExpenseEntry[],
  storeSales: StoreSale[],
  otherAssignments: OthersIncomeAssignment[],
  otherCategories: OthersIncomeCategory[],
  monthsBack = 6,
  isBn = false,
  now = new Date()
): MonthlyCashflowPoint[] {
  const otherCatMap = new Map(otherCategories.map((c) => [c.id, c]))
  const points: MonthlyCashflowPoint[] = []

  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const label = d.toLocaleDateString(isBn ? 'bn-BD' : 'en-US', { month: 'short', year: '2-digit' })

    const feeIncome = payments
      .filter((p) => (p.paidAt || p.createdAt || '').startsWith(monthKey))
      .reduce((acc, p) => acc + (Number(p.amount) || 0), 0)

    const salesIncome = storeSales
      .filter((s) => (s.createdAt || '').startsWith(monthKey))
      .reduce((acc, s) => acc + (Number(s.total) || 0), 0)

    const otherIncome = otherAssignments
      .filter((a) => a.isActive && (a.assignedDate || '').startsWith(monthKey))
      .reduce((acc, a) => {
        const cat = otherCatMap.get(a.categoryId)
        if (!cat) return acc
        const mult = a.months && a.months.length > 0 ? a.months.length : 1
        return acc + (Number(cat.amount) || 0) * mult
      }, 0)

    const monthExpenses = expenses
      .filter((e) => e.isActive !== false && (e.date || e.createdAt || '').startsWith(monthKey))
      .reduce((acc, e) => acc + (Number(e.amount) || 0), 0)

    const income = feeIncome + salesIncome + otherIncome
    points.push({
      monthKey,
      label,
      income,
      expenses: monthExpenses,
      net: income - monthExpenses,
    })
  }

  return points
}

export function computeAttendanceTrend(
  attendance: Record<string, Record<string, DayAttendance>>,
  studentIds: Set<string>,
  from: string,
  to: string,
  isBn = false
): AttendanceTrendPoint[] {
  const dates = Object.keys(attendance)
    .filter((d) => d >= from && d <= to)
    .sort()

  return dates.map((date) => {
    const dayMap = attendance[date] || {}
    let present = 0
    let absent = 0
    let onLeave = 0

    Object.entries(dayMap).forEach(([personId, rec]) => {
      if (studentIds.size > 0 && !studentIds.has(personId)) return
      if (rec.status === 'present') present += 1
      else if (rec.status === 'absent') absent += 1
      else if (rec.status === 'on-leave') onLeave += 1
    })

    const total = present + absent + onLeave
    const rate = total > 0 ? Math.round((present / total) * 100) : 0
    const label = new Date(`${date}T00:00:00`).toLocaleDateString(isBn ? 'bn-BD' : 'en-US', {
      month: 'short',
      day: 'numeric',
    })
    return { date, label, present, absent, onLeave, rate }
  })
}

export function computeClassAttendanceBreakdown(
  attendance: Record<string, Record<string, DayAttendance>>,
  students: StudentAdmission[],
  from: string,
  to: string
): ClassAttendanceRow[] {
  const active = students.filter(isStudentActive)
  const studentClassMap = new Map<string, string>()
  const classTotals = new Map<string, number>()

  active.forEach((s) => {
    const cls = s.class || 'Unassigned'
    studentClassMap.set(s.id, cls)
    classTotals.set(cls, (classTotals.get(cls) || 0) + 1)
  })

  const stats = new Map<string, { present: number; absent: number; leave: number }>()
  Object.entries(attendance).forEach(([date, dayMap]) => {
    if (date < from || date > to) return
    Object.entries(dayMap).forEach(([personId, rec]) => {
      const cls = studentClassMap.get(personId)
      if (!cls) return
      const cur = stats.get(cls) || { present: 0, absent: 0, leave: 0 }
      if (rec.status === 'present') cur.present += 1
      else if (rec.status === 'absent') cur.absent += 1
      else if (rec.status === 'on-leave') cur.leave += 1
      stats.set(cls, cur)
    })
  })

  return Array.from(classTotals.entries()).map(([className, totalStudents]) => {
    const row = stats.get(className) || { present: 0, absent: 0, leave: 0 }
    const totalMarks = row.present + row.absent + row.leave
    const rate = totalMarks > 0 ? Math.round((row.present / totalMarks) * 100) : 0
    return {
      className,
      totalStudents,
      presentMarks: row.present,
      absentMarks: row.absent,
      leaveMarks: row.leave,
      rate,
    }
  })
}

export function computeGradeDistribution(
  marks: StudentMark[],
  markConfigs: SubjectMarkConfig[],
  examId?: string,
  classId?: string
): GradeDistributionPoint[] {
  const counts = new Map<string, number>()
  GRADE_SCALE.forEach((g) => counts.set(g.letter, 0))

  const configMap = new Map<string, SubjectMarkConfig>()
  markConfigs.forEach((c) => {
    configMap.set(`${c.examId}:${c.classId}:${c.subjectId}`, c)
  })

  marks.forEach((m) => {
    if (examId && examId !== 'all' && m.examId !== examId) return
    if (classId && classId !== 'all' && m.classId !== classId) return
    const cfg = configMap.get(`${m.examId}:${m.classId}:${m.subjectId}`)
    const fullMarks = cfg?.fullMarks || 100
    const pct = fullMarks > 0 ? (m.totalMarks / fullMarks) * 100 : 0
    const letter = m.grade || computeGrade(pct).letter
    counts.set(letter, (counts.get(letter) || 0) + 1)
  })

  return GRADE_SCALE.map((g) => ({
    grade: g.letter,
    count: counts.get(g.letter) || 0,
    color: getGradeColor(g.letter),
  }))
}

export function computeSubjectPerformance(
  marks: StudentMark[],
  markConfigs: SubjectMarkConfig[],
  subjects: Subject[],
  examId?: string,
  classId?: string,
  isBn = false
): SubjectPerformanceRow[] {
  const subjMap = new Map(subjects.map((s) => [s.id, isBn ? s.nameBn || s.name : s.name]))
  const configMap = new Map<string, SubjectMarkConfig>()
  markConfigs.forEach((c) => {
    configMap.set(`${c.examId}:${c.classId}:${c.subjectId}`, c)
  })

  const grouped = new Map<
    string,
    { sumMarks: number; sumFull: number; count: number; passed: number; highest: number }
  >()

  marks.forEach((m) => {
    if (examId && examId !== 'all' && m.examId !== examId) return
    if (classId && classId !== 'all' && m.classId !== classId) return

    const cfg = configMap.get(`${m.examId}:${m.classId}:${m.subjectId}`)
    const fullMarks = cfg?.fullMarks || 100
    const passMarks = cfg?.passMarks ?? 33
    const entry = grouped.get(m.subjectId) || {
      sumMarks: 0,
      sumFull: 0,
      count: 0,
      passed: 0,
      highest: 0,
    }
    entry.sumMarks += m.totalMarks
    entry.sumFull += fullMarks
    entry.count += 1
    if (m.totalMarks >= passMarks && m.grade !== 'F') entry.passed += 1
    if (m.totalMarks > entry.highest) entry.highest = m.totalMarks
    grouped.set(m.subjectId, entry)
  })

  return Array.from(grouped.entries()).map(([subjectId, st]) => ({
    subjectId,
    subjectName: subjMap.get(subjectId) || subjectId,
    evaluatedCount: st.count,
    avgMarks: st.count > 0 ? Math.round((st.sumMarks / st.count) * 10) / 10 : 0,
    avgFull: st.count > 0 ? Math.round(st.sumFull / st.count) : 100,
    avgPct: st.sumFull > 0 ? Math.round((st.sumMarks / st.sumFull) * 100) : 0,
    passRate: st.count > 0 ? Math.round((st.passed / st.count) * 100) : 0,
    highest: st.highest,
  }))
}

export function computePaymentMethodBreakdown(
  payments: FeePayment[],
  from: string,
  to: string,
  isBn = false
): CategoryBreakdownPoint[] {
  const totals: Record<string, number> = { cash: 0, bank: 0, mobile: 0, other: 0 }
  payments.forEach((p) => {
    const dt = (p.paidAt || p.createdAt || '').split('T')[0]
    if (dt && (dt < from || dt > to)) return
    const key = p.method in totals ? p.method : 'other'
    totals[key] += Number(p.amount) || 0
  })

  const labels: Record<string, { en: string; bn: string; color: string }> = {
    cash: { en: 'Cash', bn: 'নগদ', color: '#22c55e' },
    bank: { en: 'Bank', bn: 'ব্যাংক', color: '#3b82f6' },
    mobile: { en: 'Mobile Banking', bn: 'মোবাইল ব্যাংকিং', color: '#a855f7' },
    other: { en: 'Other', bn: 'অন্যান্য', color: '#f59e0b' },
  }

  return Object.entries(totals)
    .filter(([, value]) => value > 0)
    .map(([key, value]) => ({
      name: isBn ? labels[key].bn : labels[key].en,
      value,
      color: labels[key].color,
    }))
}

export function computeExpenseCategoryBreakdown(
  expenses: ExpenseEntry[],
  categories: ExpenseCategory[],
  from: string,
  to: string,
  isBn = false
): CategoryBreakdownPoint[] {
  const catMap = new Map(categories.map((c) => [c.id, isBn ? c.nameBn || c.name : c.name]))
  const grouped = new Map<string, number>()

  expenses.forEach((e) => {
    if (e.isActive === false) return
    const dt = (e.date || e.createdAt || '').split('T')[0]
    if (dt && (dt < from || dt > to)) return
    const label = catMap.get(e.categoryId) || (isBn ? 'অন্যান্য খরচ' : 'Other Expense')
    grouped.set(label, (grouped.get(label) || 0) + (Number(e.amount) || 0))
  })

  return Array.from(grouped.entries()).map(([name, value], idx) => ({
    name,
    value,
    color: CHART_PALETTE[idx % CHART_PALETTE.length],
  }))
}

export function computeStaffDepartmentDistribution(
  teachers: Teacher[],
  departments: Department[],
  isBn = false
): CategoryBreakdownPoint[] {
  const deptMap = new Map(departments.map((d) => [d.id, isBn ? d.nameBn || d.name : d.name]))
  const grouped = new Map<string, number>()
  teachers
    .filter((t) => t.status === 'active')
    .forEach((t) => {
      const label = deptMap.get(t.departmentId) || (isBn ? 'সাধারণ' : 'General')
      grouped.set(label, (grouped.get(label) || 0) + 1)
    })

  return Array.from(grouped.entries()).map(([name, value], idx) => ({
    name,
    value,
    color: CHART_PALETTE[idx % CHART_PALETTE.length],
  }))
}

export function computeFeeStructureCollection(
  structures: FeeStructure[],
  payments: FeePayment[],
  students: StudentAdmission[],
  from: string,
  to: string,
  isBn = false
): Array<{ name: string; collected: number; expected: number }> {
  const activeStudents = students.filter(isStudentActive)
  const paidByStructure = new Map<string, number>()
  payments.forEach((p) => {
    const dt = (p.paidAt || p.createdAt || '').split('T')[0]
    if (dt && (dt < from || dt > to)) return
    paidByStructure.set(p.feeStructureId, (paidByStructure.get(p.feeStructureId) || 0) + (Number(p.amount) || 0))
  })

  return structures
    .filter((s) => s.isActive)
    .slice(0, 8)
    .map((s) => {
      const targetCount = s.studentId
        ? 1
        : activeStudents.filter((st) => !s.class || s.class === 'all' || matchesClassFilter(st.class, s.class)).length
      return {
        name: (isBn ? s.nameBn || s.name : s.name).slice(0, 18),
        collected: paidByStructure.get(s.id) || 0,
        expected: targetCount * (Number(s.amount) || 0),
      }
    })
}

export type { ExamConfig }
