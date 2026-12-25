import type { StudentAdmission } from '@/store/admissionStore'
import type { Teacher, Department } from '@/pages/teachers/types'
import type { ClassInfo } from '@/store/classStore'
import type { DayAttendance as StudentDayAttendance } from '@/store/attendanceStore'
import type { DayAttendance as TeacherDayAttendance } from '@/store/teacherStore'
import type { FeePayment, FeeStructure } from '@/store/feeStore'
import type { ExpenseEntry, ExpenseCategory } from '@/store/expenseStore'
import type { StoreSale } from '@/store/storeStore'
import type { OthersIncomeAssignment, OthersIncomeCategory } from '@/store/othersIncomeStore'
import type { ExamConfig, StudentMark, SubjectMarkConfig } from '@/store/examStore'
import { computeGrade } from '@/lib/grades'
import { matchesClassFilter, isStudentActive } from '@/pages/analytics/utils/analyticsComputations'
import { toBnNum } from '@/lib/i18n'
import type { BuiltReportData, ReportCategory, ReportColumn, ReportFilterState, ReportRow } from '../types'

interface BuildReportContext {
  isBn: boolean
  filters: ReportFilterState
  students: StudentAdmission[]
  teachers: Teacher[]
  departments: Department[]
  classes: ClassInfo[]
  studentAttendance: Record<string, Record<string, StudentDayAttendance>>
  teacherAttendance: Record<string, Record<string, TeacherDayAttendance>>
  feePayments: FeePayment[]
  feeStructures: FeeStructure[]
  expenses: ExpenseEntry[]
  expenseCategories: ExpenseCategory[]
  otherCategories: OthersIncomeCategory[]
  otherAssignments: OthersIncomeAssignment[]
  storeSales: StoreSale[]
  examConfigs: ExamConfig[]
  studentMarks: StudentMark[]
  subjectMarkConfigs: SubjectMarkConfig[]
}

function toPdfCols(cols: ReportColumn[]) {
  return cols.map((c) => ({
    key: c.key,
    label: c.label,
    labelBn: c.labelBn,
    default: c.default !== false,
  }))
}

function matchesSearch(row: ReportRow, q: string): boolean {
  if (!q) return true
  const lower = q.toLowerCase().trim()
  return Object.values(row).some((val) => String(val).toLowerCase().includes(lower))
}

export function buildStudentReport(ctx: BuildReportContext): BuiltReportData {
  const { isBn, filters, students } = ctx
  const fmt = (n: number) => (isBn ? toBnNum(n) : n.toLocaleString())

  const filtered = students.filter((s) => {
    if (!matchesClassFilter(s.class, filters.classFilter)) return false
    if (filters.statusFilter === 'active' && !isStudentActive(s)) return false
    if (filters.statusFilter === 'pending' && s.status !== 'pending') return false
    if (filters.statusFilter === 'inactive' && s.active !== false && s.status !== 'rejected') return false
    return true
  })

  const columns: ReportColumn[] = [
    { key: 'id', label: 'Student ID', labelBn: 'আইডি', default: true },
    { key: 'name', label: 'Student Name', labelBn: 'শিক্ষার্থীর নাম', default: true },
    { key: 'class', label: 'Class', labelBn: 'শ্রেণি', default: true },
    { key: 'section', label: 'Section', labelBn: 'শাখা', default: true },
    { key: 'roll', label: 'Roll', labelBn: 'রোল', align: 'center', default: true },
    { key: 'gender', label: 'Gender', labelBn: 'লিঙ্গ', default: false },
    { key: 'guardianPhone', label: 'Guardian Phone', labelBn: 'অভিভাবকের ফোন', default: true },
    { key: 'admissionDate', label: 'Admission Date', labelBn: 'ভর্তির তারিখ', default: false },
    { key: 'status', label: 'Status', labelBn: 'অবস্থা', align: 'center', default: true },
  ]

  const rows: ReportRow[] = filtered
    .map((s) => ({
      id: s.id,
      name: isBn ? s.nameBn || s.nameEn : s.nameEn,
      class: s.class || '—',
      section: s.section || '—',
      roll: s.roll || '—',
      gender: s.gender || '—',
      guardianPhone: s.guardianPhone || s.fatherPhone || s.phone || '—',
      admissionDate: (s.admissionDate || s.createdAt || '').split('T')[0] || '—',
      status:
        s.active === false
          ? isBn ? 'নিষ্ক্রিয়' : 'Inactive'
          : s.status === 'approved'
          ? isBn ? 'অনুমোদিত' : 'Active'
          : s.status === 'pending'
          ? isBn ? 'অপেক্ষমাণ' : 'Pending'
          : isBn ? 'বাতিল' : 'Rejected',
    }))
    .filter((r) => matchesSearch(r, filters.search))

  const activeCount = filtered.filter(isStudentActive).length
  const maleCount = filtered.filter((s) => (s.gender || '').toLowerCase() === 'male').length
  const femaleCount = filtered.filter((s) => (s.gender || '').toLowerCase() === 'female').length

  return {
    titleEn: 'Student Directory & Admission Report',
    titleBn: 'শিক্ষার্থী তালিকা ও ভর্তি রিপোর্ট',
    recordLabelEn: 'students',
    recordLabelBn: 'জন শিক্ষার্থী',
    columns,
    pdfColumns: toPdfCols(columns),
    rows,
    summary: [
      { label: isBn ? 'মোট তালিকাভুক্ত' : 'Matching Records', value: fmt(rows.length), color: 'var(--brand)' },
      { label: isBn ? 'সক্রিয় শিক্ষার্থী' : 'Active Students', value: fmt(activeCount), color: 'var(--green)' },
      { label: isBn ? 'ছাত্র' : 'Male Students', value: fmt(maleCount), color: 'var(--teal)' },
      { label: isBn ? 'ছাত্রী' : 'Female Students', value: fmt(femaleCount), color: 'var(--purple)' },
    ],
  }
}

export function buildTeacherReport(ctx: BuildReportContext): BuiltReportData {
  const { isBn, filters, teachers, departments } = ctx
  const fmt = (n: number) => (isBn ? toBnNum(n) : n.toLocaleString())
  const deptMap = new Map(departments.map((d) => [d.id, isBn ? d.nameBn || d.name : d.name]))

  const filtered = teachers.filter((t) => {
    if (filters.statusFilter !== 'all' && t.status !== filters.statusFilter) return false
    return true
  })

  const columns: ReportColumn[] = [
    { key: 'id', label: 'Staff ID', labelBn: 'আইডি', default: true },
    { key: 'name', label: 'Name', labelBn: 'নাম', default: true },
    { key: 'designation', label: 'Designation', labelBn: 'পদবি', default: true },
    { key: 'department', label: 'Department', labelBn: 'বিভাগ', default: true },
    { key: 'phone', label: 'Phone', labelBn: 'ফোন', default: true },
    { key: 'salary', label: 'Base Salary', labelBn: 'বেতন', align: 'right', default: true },
    { key: 'joiningDate', label: 'Joining Date', labelBn: 'যোগদানের তারিখ', default: false },
    { key: 'status', label: 'Status', labelBn: 'অবস্থা', align: 'center', default: true },
  ]

  const rows: ReportRow[] = filtered
    .map((t) => ({
      id: t.id,
      name: isBn ? t.nameBn || t.nameEn : t.nameEn,
      designation: t.designation || '—',
      department: deptMap.get(t.departmentId) || '—',
      phone: t.phone || '—',
      salary: Number(t.salary) || 0,
      joiningDate: (t.joiningDate || '').split('T')[0] || '—',
      status:
        t.status === 'active'
          ? isBn ? 'সক্রিয়' : 'Active'
          : t.status === 'on-leave'
          ? isBn ? 'ছুটিতে' : 'On Leave'
          : isBn ? 'নিষ্ক্রিয়' : 'Inactive',
    }))
    .filter((r) => matchesSearch(r, filters.search))

  const totalPayroll = filtered.reduce((acc, t) => acc + (Number(t.salary) || 0), 0)
  const activeCount = filtered.filter((t) => t.status === 'active').length

  return {
    titleEn: 'Faculty & Staff Directory Report',
    titleBn: 'শিক্ষক ও কর্মচারী রিপোর্ট',
    recordLabelEn: 'staff members',
    recordLabelBn: 'জন স্টাফ',
    columns,
    pdfColumns: toPdfCols(columns),
    rows,
    summary: [
      { label: isBn ? 'মোট তালিকা' : 'Matching Staff', value: fmt(rows.length), color: 'var(--brand)' },
      { label: isBn ? 'সক্রিয় স্টাফ' : 'Active Staff', value: fmt(activeCount), color: 'var(--green)' },
      { label: isBn ? 'মাসিক মূল বেতন' : 'Monthly Payroll Base', value: `৳${fmt(totalPayroll)}`, color: 'var(--purple)' },
      { label: isBn ? 'বিভাগ' : 'Departments', value: fmt(departments.length), color: 'var(--teal)' },
    ],
  }
}

export function buildAttendanceReport(ctx: BuildReportContext): BuiltReportData {
  const { isBn, filters, students, teachers, departments, studentAttendance, teacherAttendance } = ctx
  const fmt = (n: number) => (isBn ? toBnNum(n) : n.toLocaleString())
  const isStaff = filters.personType === 'teachers'
  const sourceMap = isStaff ? teacherAttendance : studentAttendance
  const deptMap = new Map(departments.map((d) => [d.id, isBn ? d.nameBn || d.name : d.name]))

  const people = isStaff
    ? teachers
        .filter((t) => t.status === 'active')
        .map((t) => ({
          id: t.id,
          name: isBn ? t.nameBn || t.nameEn : t.nameEn,
          group: deptMap.get(t.departmentId) || t.designation || 'Staff',
        }))
    : students
        .filter((s) => isStudentActive(s) && matchesClassFilter(s.class, filters.classFilter))
        .map((s) => ({
          id: s.id,
          name: isBn ? s.nameBn || s.nameEn : s.nameEn,
          group: `${s.class || '—'}${s.section ? ` (${s.section})` : ''}`,
        }))

  const counts = new Map<string, { present: number; absent: number; leave: number }>()
  let daysWithRecords = 0

  Object.entries(sourceMap || {}).forEach(([date, dayMap]) => {
    if (date < filters.fromDate || date > filters.toDate) return
    const entries = Object.entries(dayMap || {})
    if (entries.length > 0) daysWithRecords += 1
    entries.forEach(([personId, rec]) => {
      const cur = counts.get(personId) || { present: 0, absent: 0, leave: 0 }
      if (rec.status === 'present') cur.present += 1
      else if (rec.status === 'absent') cur.absent += 1
      else if (rec.status === 'on-leave') cur.leave += 1
      counts.set(personId, cur)
    })
  })

  const columns: ReportColumn[] = [
    { key: 'id', label: 'ID', labelBn: 'আইডি', default: true },
    { key: 'name', label: 'Name', labelBn: 'নাম', default: true },
    { key: 'group', label: isStaff ? 'Department' : 'Class & Sec', labelBn: isStaff ? 'বিভাগ' : 'শ্রেণি ও শাখা', default: true },
    { key: 'present', label: 'Present', labelBn: 'উপস্থিত', align: 'center', default: true },
    { key: 'absent', label: 'Absent', labelBn: 'অনুপস্থিত', align: 'center', default: true },
    { key: 'leave', label: 'On Leave', labelBn: 'ছুটি', align: 'center', default: true },
    { key: 'rate', label: 'Attendance %', labelBn: 'উপস্থিতি %', align: 'right', default: true },
  ]

  let totalP = 0
  let totalA = 0
  let totalL = 0

  const rows: ReportRow[] = people
    .map((p) => {
      const c = counts.get(p.id) || { present: 0, absent: 0, leave: 0 }
      totalP += c.present
      totalA += c.absent
      totalL += c.leave
      const total = c.present + c.absent + c.leave
      const rate = total > 0 ? `${Math.round((c.present / total) * 100)}%` : '0%'
      return {
        id: p.id,
        name: p.name,
        group: p.group,
        present: c.present,
        absent: c.absent,
        leave: c.leave,
        rate,
      }
    })
    .filter((r) => matchesSearch(r, filters.search))

  const allMarks = totalP + totalA + totalL
  const avgRate = allMarks > 0 ? Math.round((totalP / allMarks) * 100) : 0

  return {
    titleEn: `${isStaff ? 'Staff' : 'Student'} Attendance Summary (${filters.fromDate} – ${filters.toDate})`,
    titleBn: `${isStaff ? 'কর্মচারী' : 'শিক্ষার্থী'} উপস্থিতি রিপোর্ট (${filters.fromDate} – ${filters.toDate})`,
    recordLabelEn: 'records',
    recordLabelBn: 'টি রেকর্ড',
    columns,
    pdfColumns: toPdfCols(columns),
    rows,
    summary: [
      { label: isBn ? 'লগ করা দিন' : 'Days Logged', value: fmt(daysWithRecords), color: 'var(--brand)' },
      { label: isBn ? 'গড় উপস্থিতি' : 'Avg Attendance Rate', value: `${fmt(avgRate)}%`, color: 'var(--green)' },
      { label: isBn ? 'মোট উপস্থিত' : 'Total Present', value: fmt(totalP), color: 'var(--teal)' },
      { label: isBn ? 'অনুপস্থিত ও ছুটি' : 'Absent & Leave', value: fmt(totalA + totalL), color: 'var(--amber)' },
    ],
  }
}

export function buildFinanceReport(ctx: BuildReportContext): BuiltReportData {
  const {
    isBn,
    filters,
    students,
    feePayments,
    feeStructures,
    expenses,
    expenseCategories,
    otherCategories,
    otherAssignments,
    storeSales,
  } = ctx
  const fmt = (n: number) => (isBn ? toBnNum(n) : n.toLocaleString())

  const studentMap = new Map(students.map((s) => [s.id, isBn ? s.nameBn || s.nameEn : s.nameEn]))
  const feeStructMap = new Map(feeStructures.map((s) => [s.id, isBn ? s.nameBn || s.name : s.name]))
  const expCatMap = new Map(expenseCategories.map((c) => [c.id, isBn ? c.nameBn || c.name : c.name]))
  const otherCatMap = new Map(otherCategories.map((c) => [c.id, c]))

  const ledger: Array<ReportRow & { rawAmount: number; flow: 'in' | 'out' }> = []

  const inRange = (dt?: string) => {
    const clean = (dt || '').split('T')[0]
    return !clean || (clean >= filters.fromDate && clean <= filters.toDate)
  }

  if (filters.financeType === 'all' || filters.financeType === 'fee') {
    feePayments.forEach((p) => {
      const date = (p.paidAt || p.createdAt || '').split('T')[0]
      if (!inRange(date)) return
      const amt = Number(p.amount) || 0
      ledger.push({
        date: date || '—',
        reference: p.receiptNo || p.reference || p.id,
        type: isBn ? 'শিক্ষার্থী ফি' : 'Fee Payment',
        description: `${feeStructMap.get(p.feeStructureId) || 'Fee'} · ${studentMap.get(p.studentId) || p.studentId}`,
        method: p.method,
        amount: `+৳${amt.toLocaleString()}`,
        rawAmount: amt,
        flow: 'in',
      })
    })
  }

  if (filters.financeType === 'all' || filters.financeType === 'other') {
    otherAssignments.forEach((a) => {
      if (!a.isActive) return
      const date = (a.assignedDate || '').split('T')[0]
      if (!inRange(date)) return
      const cat = otherCatMap.get(a.categoryId)
      if (!cat) return
      const mult = a.months && a.months.length > 0 ? a.months.length : 1
      const amt = (Number(cat.amount) || 0) * mult
      ledger.push({
        date: date || '—',
        reference: a.id,
        type: isBn ? 'অন্যান্য আয়' : 'Other Income',
        description: `${isBn ? cat.nameBn || cat.name : cat.name} · ${studentMap.get(a.studentId) || a.studentId}`,
        method: 'other',
        amount: `+৳${amt.toLocaleString()}`,
        rawAmount: amt,
        flow: 'in',
      })
    })
  }

  if (filters.financeType === 'all' || filters.financeType === 'store') {
    storeSales.forEach((s) => {
      const date = (s.createdAt || '').split('T')[0]
      if (!inRange(date)) return
      const amt = Number(s.total) || 0
      ledger.push({
        date: date || '—',
        reference: s.id,
        type: isBn ? 'স্টোর বিক্রয়' : 'Store Sale',
        description: s.soldToName || (isBn ? 'নগদ বিক্রয়' : 'Counter Sale'),
        method: s.paymentMethod,
        amount: `+৳${amt.toLocaleString()}`,
        rawAmount: amt,
        flow: 'in',
      })
    })
  }

  if (filters.financeType === 'all' || filters.financeType === 'expense') {
    expenses.forEach((e) => {
      if (e.isActive === false) return
      const date = (e.date || e.createdAt || '').split('T')[0]
      if (!inRange(date)) return
      const amt = Number(e.amount) || 0
      ledger.push({
        date: date || '—',
        reference: e.id,
        type: isBn ? 'খরচ' : 'Expense',
        description: `${expCatMap.get(e.categoryId) || 'Expense'}${e.description ? ` · ${isBn ? e.descriptionBn || e.description : e.description}` : ''}`,
        method: e.paymentMethod,
        amount: `-৳${amt.toLocaleString()}`,
        rawAmount: amt,
        flow: 'out',
      })
    })
  }

  ledger.sort((a, b) => String(b.date).localeCompare(String(a.date)))

  const filteredLedger = ledger.filter((row) => matchesSearch(row, filters.search))
  const totalIn = filteredLedger.filter((r) => r.flow === 'in').reduce((acc, r) => acc + r.rawAmount, 0)
  const totalOut = filteredLedger.filter((r) => r.flow === 'out').reduce((acc, r) => acc + r.rawAmount, 0)
  const net = totalIn - totalOut

  const columns: ReportColumn[] = [
    { key: 'date', label: 'Date', labelBn: 'তারিখ', default: true },
    { key: 'reference', label: 'Ref / Receipt', labelBn: 'রেফারেন্স / রসিদ', default: true },
    { key: 'type', label: 'Entry Type', labelBn: 'ধরন', default: true },
    { key: 'description', label: 'Description', labelBn: 'বিবরণ', default: true },
    { key: 'method', label: 'Method', labelBn: 'মাধ্যম', align: 'center', default: true },
    { key: 'amount', label: 'Amount', labelBn: 'পরিমাণ', align: 'right', default: true },
  ]

  const rows: ReportRow[] = filteredLedger.map(({ date, reference, type, description, method, amount }) => ({
    date,
    reference,
    type,
    description,
    method,
    amount,
  }))

  return {
    titleEn: `Financial Ledger Report (${filters.fromDate} – ${filters.toDate})`,
    titleBn: `আর্থিক লেনদেন রিপোর্ট (${filters.fromDate} – ${filters.toDate})`,
    recordLabelEn: 'transactions',
    recordLabelBn: 'টি লেনদেন',
    columns,
    pdfColumns: toPdfCols(columns),
    rows,
    summary: [
      { label: isBn ? 'মোট আয়' : 'Total Inflow', value: `৳${fmt(totalIn)}`, color: 'var(--green)' },
      { label: isBn ? 'মোট খরচ' : 'Total Outflow', value: `৳${fmt(totalOut)}`, color: 'var(--red)' },
      { label: isBn ? 'নিট ব্যালেন্স' : 'Net Balance', value: `${net < 0 ? '-' : ''}৳${fmt(Math.abs(net))}`, color: net >= 0 ? 'var(--brand)' : 'var(--red)' },
      { label: isBn ? 'মোট লেনদেন' : 'Transactions', value: fmt(rows.length), color: 'var(--purple)' },
    ],
  }
}

export function buildExamReport(ctx: BuildReportContext): BuiltReportData {
  const { isBn, filters, students, classes, examConfigs, studentMarks, subjectMarkConfigs } = ctx
  const fmt = (n: number) => (isBn ? toBnNum(n) : n.toLocaleString())

  const studentMap = new Map(students.map((s) => [s.id, s]))
  const classNameMap = new Map(classes.map((c) => [c.id, isBn ? c.nameBn || c.name : c.name]))
  const examNameMap = new Map(examConfigs.map((e) => [e.id, isBn ? e.nameBn || e.name : e.name]))
  const cfgMap = new Map(subjectMarkConfigs.map((c) => [`${c.examId}:${c.classId}:${c.subjectId}`, c]))

  const selectedClassId =
    filters.classFilter === 'all'
      ? 'all'
      : classes.find((c) => c.name === filters.classFilter)?.id || filters.classFilter

  const grouped = new Map<
    string,
    {
      studentId: string
      examId: string
      classId: string
      subjects: number
      obtained: number
      full: number
      hasFailed: boolean
    }
  >()

  studentMarks.forEach((m) => {
    if (filters.examId !== 'all' && m.examId !== filters.examId) return
    if (selectedClassId !== 'all' && m.classId !== selectedClassId) return

    const cfg = cfgMap.get(`${m.examId}:${m.classId}:${m.subjectId}`)
    const fullMarks = cfg?.fullMarks || 100
    const passMarks = cfg?.passMarks ?? 33
    const failedSub = m.totalMarks < passMarks || m.grade === 'F'

    const key = `${m.examId}:${m.studentId}`
    const cur = grouped.get(key) || {
      studentId: m.studentId,
      examId: m.examId,
      classId: m.classId,
      subjects: 0,
      obtained: 0,
      full: 0,
      hasFailed: false,
    }
    cur.subjects += 1
    cur.obtained += m.totalMarks
    cur.full += fullMarks
    if (failedSub) cur.hasFailed = true
    grouped.set(key, cur)
  })

  const columns: ReportColumn[] = [
    { key: 'studentId', label: 'Student ID', labelBn: 'আইডি', default: true },
    { key: 'name', label: 'Student Name', labelBn: 'শিক্ষার্থীর নাম', default: true },
    { key: 'class', label: 'Class', labelBn: 'শ্রেণি', default: true },
    { key: 'exam', label: 'Examination', labelBn: 'পরীক্ষা', default: true },
    { key: 'subjects', label: 'Subjects', labelBn: 'বিষয়', align: 'center', default: true },
    { key: 'marks', label: 'Obtained / Full', labelBn: 'প্রাপ্ত / পূর্ণ', align: 'center', default: true },
    { key: 'pct', label: 'Percentage', labelBn: 'শতাংশ', align: 'right', default: true },
    { key: 'grade', label: 'Grade', labelBn: 'গ্রেড', align: 'center', default: true },
    { key: 'status', label: 'Result', labelBn: 'ফলাফল', align: 'center', default: true },
  ]

  let passedCount = 0
  let highestPct = 0
  let sumPct = 0

  const rawRows: ReportRow[] = Array.from(grouped.values())
    .map((g) => {
      const stu = studentMap.get(g.studentId)
      const pct = g.full > 0 ? Math.round((g.obtained / g.full) * 1000) / 10 : 0
      const grade = g.hasFailed ? 'F' : computeGrade(pct).letter
      const passed = !g.hasFailed && grade !== 'F'
      if (passed) passedCount += 1
      if (pct > highestPct) highestPct = pct
      sumPct += pct

      return {
        studentId: g.studentId,
        name: stu ? (isBn ? stu.nameBn || stu.nameEn : stu.nameEn) : g.studentId,
        class: stu?.class || classNameMap.get(g.classId) || '—',
        exam: examNameMap.get(g.examId) || g.examId,
        subjects: g.subjects,
        marks: `${g.obtained} / ${g.full}`,
        pct: `${pct}%`,
        grade,
        status: passed ? (isBn ? 'উত্তীর্ণ' : 'Passed') : (isBn ? 'অনুত্তীর্ণ' : 'Failed'),
      }
    })
    .filter((r) => {
      if (filters.statusFilter === 'passed' && r.grade === 'F') return false
      if (filters.statusFilter === 'failed' && r.grade !== 'F') return false
      return matchesSearch(r, filters.search)
    })

  const totalEvaluated = grouped.size
  const passRate = totalEvaluated > 0 ? Math.round((passedCount / totalEvaluated) * 100) : 0
  const avgPct = totalEvaluated > 0 ? Math.round((sumPct / totalEvaluated) * 10) / 10 : 0

  return {
    titleEn: 'Examination Tabulation & Result Report',
    titleBn: 'পরীক্ষার ফলাফল ও ট্যাবুলেশন রিপোর্ট',
    recordLabelEn: 'results',
    recordLabelBn: 'টি ফলাফল',
    columns,
    pdfColumns: toPdfCols(columns),
    rows: rawRows,
    summary: [
      { label: isBn ? 'মূল্যায়িত শিক্ষার্থী' : 'Evaluated', value: fmt(rawRows.length), color: 'var(--brand)' },
      { label: isBn ? 'পাসের হার' : 'Pass Rate', value: `${fmt(passRate)}%`, color: 'var(--green)' },
      { label: isBn ? 'গড় নম্বর %' : 'Average %', value: `${avgPct}%`, color: 'var(--teal)' },
      { label: isBn ? 'সর্বোচ্চ %' : 'Highest %', value: `${highestPct}%`, color: 'var(--purple)' },
    ],
  }
}

export function buildActiveReport(category: ReportCategory, ctx: BuildReportContext): BuiltReportData {
  switch (category) {
    case 'students':
      return buildStudentReport(ctx)
    case 'teachers':
      return buildTeacherReport(ctx)
    case 'attendance':
      return buildAttendanceReport(ctx)
    case 'finance':
      return buildFinanceReport(ctx)
    case 'exams':
      return buildExamReport(ctx)
  }
}

export function exportReportToCSV(report: BuiltReportData, filename: string, isBn: boolean) {
  const headers = report.columns.map((c) => (isBn ? c.labelBn : c.label))
  const csvEscape = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const lines = [
    headers.map(csvEscape).join(','),
    ...report.rows.map((r) => report.columns.map((c) => csvEscape(r[c.key] ?? '')).join(',')),
  ]
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
