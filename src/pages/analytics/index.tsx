import { useState, useMemo, useRef, useCallback, useEffect } from 'react'
import {
  BarChart3,
  Users,
  GraduationCap,
  CalendarCheck,
  Wallet,
  Award,
  RefreshCw,
} from 'lucide-react'
import { useBn } from '@/hooks/useBn'
import { useTabSlider } from '@/hooks/useTabSlider'
import { useSessionStudents, useAdmissionStore } from '@/store/admissionStore'
import { useTeacherStore } from '@/store/teacherStore'
import { useClassStore } from '@/store/classStore'
import { useAttendanceStore } from '@/store/attendanceStore'
import { useExamStore } from '@/store/examStore'
import { useFeeStore } from '@/store/feeStore'
import { useExpenseStore } from '@/store/expenseStore'
import { useOthersIncomeStore } from '@/store/othersIncomeStore'
import { useStoreStore } from '@/store/storeStore'
import { useLibraryStore } from '@/store/libraryStore'
import { useTransportStore } from '@/store/transportStore'
import { useHostelStore } from '@/store/hostelStore'
import { isLocalComputerMode } from '@/lib/storageMode'
import { getSlug } from '@/lib/storage'
import { selectCls } from '@/lib/styles'
import { toBnNum } from '@/lib/i18n'
import type { AnalyticsTab, DatePreset } from './types'
import {
  resolveDateRange,
  isStudentActive,
  matchesClassFilter,
  computeClassEnrollment,
  computeMonthlyCashflow,
  computeAttendanceTrend,
  computeClassAttendanceBreakdown,
  computeGradeDistribution,
  computeSubjectPerformance,
  computePaymentMethodBreakdown,
  computeExpenseCategoryBreakdown,
  computeStaffDepartmentDistribution,
  computeFeeStructureCollection,
} from './utils/analyticsComputations'
import { OverviewAnalyticsTab } from './tabs/OverviewAnalyticsTab'
import { AttendanceAnalyticsTab } from './tabs/AttendanceAnalyticsTab'
import { AcademicAnalyticsTab } from './tabs/AcademicAnalyticsTab'
import { FinanceAnalyticsTab } from './tabs/FinanceAnalyticsTab'

export default function AnalyticsPage() {
  const isBn = useBn()
  const students = useSessionStudents()
  const teachers = useTeacherStore((s) => s.teachers)
  const departments = useTeacherStore((s) => s.departments)
  const subjects = useTeacherStore((s) => s.subjects)
  const teacherAttendance = useTeacherStore((s) => s.attendance)
  const classes = useClassStore((s) => s.classes)
  const attendance = useAttendanceStore((s) => s.attendance)
  const examConfigs = useExamStore((s) => s.examConfigs)
  const studentMarks = useExamStore((s) => s.studentMarks)
  const subjectMarkConfigs = useExamStore((s) => s.subjectMarkConfigs)
  const feePayments = useFeeStore((s) => s.payments)
  const feeStructures = useFeeStore((s) => s.structures)
  const expenses = useExpenseStore((s) => s.expenses)
  const expenseCategories = useExpenseStore((s) => s.categories)
  const otherCategories = useOthersIncomeStore((s) => s.categories)
  const otherAssignments = useOthersIncomeStore((s) => s.assignments)
  const storeSales = useStoreStore((s) => s.sales)
  const libraryBooks = useLibraryStore((s) => s.books)
  const libraryBorrowings = useLibraryStore((s) => s.borrowings)
  const transportAssignments = useTransportStore((s) => s.assignments)
  const hostelAssignments = useHostelStore((s) => s.assignments)

  const [activeTab, setActiveTab] = useState<AnalyticsTab>('overview')
  const [datePreset, setDatePreset] = useState<DatePreset>('30d')
  const [selectedClass, setSelectedClass] = useState<string>('all')
  const [selectedExamId, setSelectedExamId] = useState<string>('all')
  const [refreshing, setRefreshing] = useState(false)

  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const sliderRef = useRef<HTMLDivElement>(null)
  useTabSlider({ activeTab, tabRefs, sliderRef, scrollIntoView: true })

  const syncData = useCallback(async () => {
    if (isLocalComputerMode()) return
    setRefreshing(true)
    const slug = getSlug() || undefined
    try {
      await Promise.allSettled([
        useAdmissionStore.getState().syncFromServer(),
        useTeacherStore.getState().syncFromServer(),
        useClassStore.getState().syncFromServer(slug),
        useAttendanceStore.getState().syncFromServer(slug),
        useExamStore.getState().syncFromServer(slug),
        useFeeStore.getState().syncFromServer(slug),
        useExpenseStore.getState().syncFromServer(slug),
        useOthersIncomeStore.getState().syncFromServer(slug),
        useStoreStore.getState().syncFromServer(slug),
      ])
    } finally {
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    void syncData()
  }, [syncData])

  const dateRange = useMemo(() => resolveDateRange(datePreset), [datePreset])

  const filteredStudents = useMemo(
    () => students.filter((s) => matchesClassFilter(s.class, selectedClass)),
    [students, selectedClass]
  )

  const activeStudents = useMemo(
    () => filteredStudents.filter(isStudentActive),
    [filteredStudents]
  )

  const activeTeachers = useMemo(
    () => teachers.filter((t) => t.status === 'active'),
    [teachers]
  )

  const activeStudentIds = useMemo(
    () => new Set(activeStudents.map((s) => s.id)),
    [activeStudents]
  )

  const selectedClassId = useMemo(() => {
    if (selectedClass === 'all') return 'all'
    return classes.find((c) => c.name === selectedClass)?.id || 'all'
  }, [classes, selectedClass])

  const attendanceTrend = useMemo(
    () => computeAttendanceTrend(attendance, activeStudentIds, dateRange.from, dateRange.to, isBn),
    [attendance, activeStudentIds, dateRange.from, dateRange.to, isBn]
  )

  const overallAttendanceRate = useMemo(() => {
    const totals = attendanceTrend.reduce(
      (acc, pt) => ({ p: acc.p + pt.present, all: acc.all + pt.present + pt.absent + pt.onLeave }),
      { p: 0, all: 0 }
    )
    return totals.all > 0 ? Math.round((totals.p / totals.all) * 100) : 0
  }, [attendanceTrend])

  const staffAttendanceSummary = useMemo(() => {
    const teacherIds = new Set(activeTeachers.map((t) => t.id))
    let present = 0
    let absent = 0
    let onLeave = 0
    Object.entries(teacherAttendance || {}).forEach(([date, dayMap]) => {
      if (date < dateRange.from || date > dateRange.to) return
      Object.entries(dayMap || {}).forEach(([id, rec]) => {
        if (teacherIds.size > 0 && !teacherIds.has(id)) return
        if (rec.status === 'present') present += 1
        else if (rec.status === 'absent') absent += 1
        else if (rec.status === 'on-leave') onLeave += 1
      })
    })
    const total = present + absent + onLeave
    return {
      present,
      absent,
      onLeave,
      rate: total > 0 ? Math.round((present / total) * 100) : 0,
    }
  }, [teacherAttendance, activeTeachers, dateRange.from, dateRange.to])

  const financeTotals = useMemo(() => {
    const inRange = (dt?: string) => {
      const clean = (dt || '').split('T')[0]
      return !clean || (clean >= dateRange.from && clean <= dateRange.to)
    }
    const feeCollected = feePayments
      .filter((p) => inRange(p.paidAt || p.createdAt))
      .reduce((acc, p) => acc + (Number(p.amount) || 0), 0)
    const storeIncome = storeSales
      .filter((s) => inRange(s.createdAt))
      .reduce((acc, s) => acc + (Number(s.total) || 0), 0)
    const otherCatMap = new Map(otherCategories.map((c) => [c.id, c]))
    const otherIncome = otherAssignments
      .filter((a) => a.isActive && inRange(a.assignedDate))
      .reduce((acc, a) => {
        const cat = otherCatMap.get(a.categoryId)
        if (!cat) return acc
        const mult = a.months && a.months.length > 0 ? a.months.length : 1
        return acc + (Number(cat.amount) || 0) * mult
      }, 0)
    const totalExpenses = expenses
      .filter((e) => e.isActive !== false && inRange(e.date || e.createdAt))
      .reduce((acc, e) => acc + (Number(e.amount) || 0), 0)

    return {
      feeCollected,
      otherIncome,
      storeSales: storeIncome,
      expenses: totalExpenses,
      netBalance: feeCollected + otherIncome + storeIncome - totalExpenses,
    }
  }, [feePayments, storeSales, otherCategories, otherAssignments, expenses, dateRange.from, dateRange.to])

  const cashflow = useMemo(
    () =>
      computeMonthlyCashflow(
        feePayments,
        expenses,
        storeSales,
        otherAssignments,
        otherCategories,
        6,
        isBn
      ),
    [feePayments, expenses, storeSales, otherAssignments, otherCategories, isBn]
  )

  const classEnrollment = useMemo(
    () => computeClassEnrollment(filteredStudents, classes),
    [filteredStudents, classes]
  )

  const classAttendanceBreakdown = useMemo(
    () => computeClassAttendanceBreakdown(attendance, filteredStudents, dateRange.from, dateRange.to),
    [attendance, filteredStudents, dateRange.from, dateRange.to]
  )

  const staffByDept = useMemo(
    () => computeStaffDepartmentDistribution(teachers, departments, isBn),
    [teachers, departments, isBn]
  )

  const gradeDist = useMemo(
    () => computeGradeDistribution(studentMarks, subjectMarkConfigs, selectedExamId, selectedClassId),
    [studentMarks, subjectMarkConfigs, selectedExamId, selectedClassId]
  )

  const subjectPerf = useMemo(
    () => computeSubjectPerformance(studentMarks, subjectMarkConfigs, subjects, selectedExamId, selectedClassId, isBn),
    [studentMarks, subjectMarkConfigs, subjects, selectedExamId, selectedClassId, isBn]
  )

  const methodBreakdown = useMemo(
    () => computePaymentMethodBreakdown(feePayments, dateRange.from, dateRange.to, isBn),
    [feePayments, dateRange.from, dateRange.to, isBn]
  )

  const expenseBreakdown = useMemo(
    () => computeExpenseCategoryBreakdown(expenses, expenseCategories, dateRange.from, dateRange.to, isBn),
    [expenses, expenseCategories, dateRange.from, dateRange.to, isBn]
  )

  const feeStructureCollection = useMemo(
    () => computeFeeStructureCollection(feeStructures, feePayments, filteredStudents, dateRange.from, dateRange.to, isBn),
    [feeStructures, feePayments, filteredStudents, dateRange.from, dateRange.to, isBn]
  )

  const facilitySummary = useMemo(
    () => ({
      booksCount: libraryBooks.length,
      borrowedCount: libraryBorrowings.filter((b) => b.status === 'borrowed' || b.status === 'overdue').length,
      transportStudents: transportAssignments.filter((a) => a.isActive).length,
      hostelStudents: hostelAssignments.filter((a) => a.isActive).length,
      storeSalesCount: storeSales.length,
    }),
    [libraryBooks, libraryBorrowings, transportAssignments, hostelAssignments, storeSales]
  )

  const fmt = (n: number) => (isBn ? toBnNum(n) : n.toLocaleString())

  const tabs: Array<{ id: AnalyticsTab; labelEn: string; labelBn: string; icon: typeof BarChart3; color: string }> = [
    { id: 'overview', labelEn: 'Overview', labelBn: 'একনজরে', icon: BarChart3, color: 'var(--brand)' },
    { id: 'attendance', labelEn: 'Attendance', labelBn: 'উপস্থিতি', icon: CalendarCheck, color: 'var(--teal)' },
    { id: 'academics', labelEn: 'Academics', labelBn: 'একাডেমিক', icon: Award, color: 'var(--purple)' },
    { id: 'finance', labelEn: 'Finance', labelBn: 'অর্থ ও হিসাব', icon: Wallet, color: 'var(--green)' },
  ]

  const presets: Array<{ id: DatePreset; labelEn: string; labelBn: string }> = [
    { id: '7d', labelEn: '7 Days', labelBn: '৭ দিন' },
    { id: '30d', labelEn: '30 Days', labelBn: '৩০ দিন' },
    { id: 'month', labelEn: 'This Month', labelBn: 'চলতি মাস' },
    { id: 'year', labelEn: 'This Year', labelBn: 'চলতি বছর' },
  ]

  const studentRatio =
    activeTeachers.length > 0 ? Math.round((activeStudents.length / activeTeachers.length) * 10) / 10 : 0

  return (
    <div className="w-full space-y-5 pb-12">
      {/* Header & Global Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-[1.375rem] font-semibold text-[var(--text-primary)]">
            {isBn ? 'প্রতিষ্ঠান বিশ্লেষণ ও ড্যাশবোর্ড' : 'Analytics & Insights'}
          </h1>
          <p className="text-[0.8125rem] text-[var(--text-secondary)] mt-0.5">
            {isBn
              ? `${fmt(activeStudents.length)} সক্রিয় শিক্ষার্থী · ${fmt(activeTeachers.length)} শিক্ষক ও স্টাফ · ${dateRange.from} – ${dateRange.to}`
              : `${fmt(activeStudents.length)} active students · ${fmt(activeTeachers.length)} active staff · ${dateRange.from} – ${dateRange.to}`}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setDatePreset(p.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border-none cursor-pointer transition-colors ${
                  datePreset === p.id
                    ? 'bg-[var(--brand)] text-white shadow-2xs font-semibold'
                    : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isBn ? p.labelBn : p.labelEn}
              </button>
            ))}
          </div>

          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            aria-label={isBn ? 'শ্রেণি ফিল্টার' : 'Filter by Class'}
            className={`${selectCls} min-w-[8.5rem]`}
          >
            <option value="all">{isBn ? 'সকল শ্রেণি' : 'All Classes'}</option>
            {classes.map((c) => (
              <option key={c.id} value={c.name}>
                {isBn ? c.nameBn || c.name : c.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void syncData()}
            disabled={refreshing}
            className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-medium cursor-pointer"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            <span>{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Hero KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          {
            label: isBn ? 'সক্রিয় শিক্ষার্থী' : 'Active Students',
            value: fmt(activeStudents.length),
            sub: `${fmt(filteredStudents.filter((s) => s.status === 'pending').length)} ${isBn ? 'অপেক্ষমাণ ভর্তি' : 'pending'}`,
            icon: <GraduationCap size={15} />,
            color: 'var(--brand)',
          },
          {
            label: isBn ? 'শিক্ষক ও স্টাফ' : 'Faculty & Staff',
            value: fmt(activeTeachers.length),
            sub: `${isBn ? 'অনুপাত' : 'Ratio'} ${studentRatio}:1`,
            icon: <Users size={15} />,
            color: 'var(--purple)',
          },
          {
            label: isBn ? 'উপস্থিতির হার' : 'Attendance Rate',
            value: `${fmt(overallAttendanceRate)}%`,
            sub: `${fmt(attendanceTrend.length)} ${isBn ? 'কার্যদিবস লগ' : 'days logged'}`,
            icon: <CalendarCheck size={15} />,
            color: 'var(--teal)',
          },
          {
            label: isBn ? 'নিট আর্থিক ব্যালেন্স' : 'Net Financial Balance',
            value: `${financeTotals.netBalance < 0 ? '-' : ''}৳${fmt(Math.abs(financeTotals.netBalance))}`,
            sub: `${isBn ? 'মোট আদায়' : 'Inflow'} ৳${fmt(financeTotals.feeCollected + financeTotals.otherIncome + financeTotals.storeSales)}`,
            icon: <Wallet size={15} />,
            color: financeTotals.netBalance >= 0 ? 'var(--green)' : 'var(--red)',
          },
        ].map((card) => (
          <div
            key={card.label}
            className="flex flex-col justify-between p-4 sm:p-5 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-2xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[0.6875rem] font-medium text-[var(--text-muted)] truncate">
                {card.label}
              </span>
              <div
                className="w-7 h-7 rounded-lg bg-[var(--bg-secondary)] flex items-center justify-center shrink-0"
                style={{ color: card.color }}
              >
                {card.icon}
              </div>
            </div>
            <div className="my-2 text-[1.875rem] sm:text-[2rem] font-extrabold tracking-tight leading-none text-[var(--text-primary)] tabular-nums">
              {card.value}
            </div>
            <div className="text-[0.6875rem] text-[var(--text-secondary)] truncate">{card.sub}</div>
          </div>
        ))}
      </div>

      {/* Sliding Pill Tab Navigation */}
      <div className="relative glass rounded-xl border border-[var(--border)] shadow-2xs w-full overflow-hidden">
        <div className="relative flex gap-[0.375rem] p-[0.3125rem] overflow-x-auto scrollbar-hide w-full">
          <div
            ref={sliderRef}
            className="pointer-events-none absolute top-[0.3125rem] bottom-[0.3125rem] rounded-[0.5625rem] [transition:width_300ms_ease-out,transform_300ms_ease-out,background-color_300ms_ease-out] z-0"
            style={{
              background: tabs.find((t) => t.id === activeTab)?.color || 'var(--brand)',
              boxShadow: '0 2px 8px rgba(99,102,241,0.28)',
            }}
          />
          {tabs.map((tab) => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  if (el) tabRefs.current.set(tab.id, el)
                }}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative z-10 flex-1 min-w-max flex items-center justify-center gap-[0.375rem] py-2 px-3 sm:px-4 rounded-[0.5625rem] border-none cursor-pointer text-[0.8125rem] font-medium font-[inherit] transition-colors duration-200 whitespace-nowrap ${
                  isActive ? 'text-white font-semibold' : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
                style={{ background: 'transparent' }}
              >
                <Icon size={15} className="shrink-0" />
                <span>{isBn ? tab.labelBn : tab.labelEn}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Active Tab Content */}
      {activeTab === 'overview' && (
        <OverviewAnalyticsTab
          isBn={isBn}
          cashflow={cashflow}
          classEnrollment={classEnrollment}
          staffByDept={staffByDept}
          facilitySummary={facilitySummary}
        />
      )}

      {activeTab === 'attendance' && (
        <AttendanceAnalyticsTab
          isBn={isBn}
          trend={attendanceTrend}
          classBreakdown={classAttendanceBreakdown}
          staffSummary={staffAttendanceSummary}
        />
      )}

      {activeTab === 'academics' && (
        <AcademicAnalyticsTab
          isBn={isBn}
          exams={examConfigs}
          selectedExamId={selectedExamId}
          onSelectExam={setSelectedExamId}
          gradeDist={gradeDist}
          subjectPerf={subjectPerf}
        />
      )}

      {activeTab === 'finance' && (
        <FinanceAnalyticsTab
          isBn={isBn}
          methodBreakdown={methodBreakdown}
          expenseBreakdown={expenseBreakdown}
          feeStructureCollection={feeStructureCollection}
          totals={{
            feeCollected: financeTotals.feeCollected,
            otherIncome: financeTotals.otherIncome,
            storeSales: financeTotals.storeSales,
            expenses: financeTotals.expenses,
          }}
        />
      )}
    </div>
  )
}
