import { useState, useMemo, useRef, useCallback, useEffect } from 'react'
import {
  Users,
  UserCheck,
  CalendarCheck,
  Wallet,
  Award,
  FileSpreadsheet,
  FileText,
  Download,
  RefreshCw,
} from 'lucide-react'
import { useBn } from '@/hooks/useBn'
import { usePermission } from '@/hooks/usePermission'
import { useTabSlider } from '@/hooks/useTabSlider'
import { useSessionStudents, useAdmissionStore } from '@/store/admissionStore'
import { useTeacherStore } from '@/store/teacherStore'
import { useClassStore } from '@/store/classStore'
import { useAttendanceStore } from '@/store/attendanceStore'
import { useFeeStore } from '@/store/feeStore'
import { useExpenseStore } from '@/store/expenseStore'
import { useOthersIncomeStore } from '@/store/othersIncomeStore'
import { useStoreStore } from '@/store/storeStore'
import { useExamStore } from '@/store/examStore'
import { isLocalComputerMode } from '@/lib/storageMode'
import { getSlug } from '@/lib/storage'
import { XLSX } from '@/lib/excelExport'
import { openPrintWindow } from '@/lib/pdf'
import { GenericPDFOptionsModal } from '@/components/shared/GenericPDFOptionsModal'
import type { GenericPDFOptionsResult } from '@/components/shared/GenericPDFOptionsModal'
import type { ReportCategory, ReportFilterState } from './types'
import { buildActiveReport, exportReportToCSV } from './utils/reportBuilders'
import { buildReportPrintHTML, getReportPrintCSS } from './utils/reportPrintTemplate'
import { ReportFilterBar } from './components/ReportFilterBar'
import { ReportTablePreview } from './components/ReportTablePreview'

export default function ReportsPage() {
  const isBn = useBn()
  const { canExport, canPrint } = usePermission()

  const students = useSessionStudents()
  const teachers = useTeacherStore((s) => s.teachers)
  const departments = useTeacherStore((s) => s.departments)
  const teacherAttendance = useTeacherStore((s) => s.attendance)
  const classes = useClassStore((s) => s.classes)
  const studentAttendance = useAttendanceStore((s) => s.attendance)
  const feePayments = useFeeStore((s) => s.payments)
  const feeStructures = useFeeStore((s) => s.structures)
  const expenses = useExpenseStore((s) => s.expenses)
  const expenseCategories = useExpenseStore((s) => s.categories)
  const otherCategories = useOthersIncomeStore((s) => s.categories)
  const otherAssignments = useOthersIncomeStore((s) => s.assignments)
  const storeSales = useStoreStore((s) => s.sales)
  const examConfigs = useExamStore((s) => s.examConfigs)
  const studentMarks = useExamStore((s) => s.studentMarks)
  const subjectMarkConfigs = useExamStore((s) => s.subjectMarkConfigs)

  const today = new Date().toISOString().split('T')[0]
  const monthStart = (() => {
    const d = new Date()
    d.setDate(1)
    return d.toISOString().split('T')[0]
  })()

  const [category, setCategory] = useState<ReportCategory>('students')
  const [filters, setFilters] = useState<ReportFilterState>({
    search: '',
    classFilter: 'all',
    statusFilter: 'all',
    fromDate: monthStart,
    toDate: today,
    personType: 'students',
    financeType: 'all',
    examId: 'all',
  })
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(20)
  const [showPdfModal, setShowPdfModal] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const sliderRef = useRef<HTMLDivElement>(null)
  useTabSlider({ activeTab: category, tabRefs, sliderRef, scrollIntoView: true })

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
        useFeeStore.getState().syncFromServer(slug),
        useExpenseStore.getState().syncFromServer(slug),
        useOthersIncomeStore.getState().syncFromServer(slug),
        useStoreStore.getState().syncFromServer(slug),
        useExamStore.getState().syncFromServer(slug),
      ])
    } finally {
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    void syncData()
  }, [syncData])

  const updateFilters = useCallback((patch: Partial<ReportFilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }))
    setPage(1)
  }, [])

  const handleCategoryChange = useCallback((next: ReportCategory) => {
    setCategory(next)
    setFilters((prev) => ({ ...prev, statusFilter: 'all', search: '' }))
    setPage(1)
  }, [])

  const report = useMemo(
    () =>
      buildActiveReport(category, {
        isBn,
        filters,
        students,
        teachers,
        departments,
        classes,
        studentAttendance,
        teacherAttendance,
        feePayments,
        feeStructures,
        expenses,
        expenseCategories,
        otherCategories,
        otherAssignments,
        storeSales,
        examConfigs,
        studentMarks,
        subjectMarkConfigs,
      }),
    [
      category,
      isBn,
      filters,
      students,
      teachers,
      departments,
      classes,
      studentAttendance,
      teacherAttendance,
      feePayments,
      feeStructures,
      expenses,
      expenseCategories,
      otherCategories,
      otherAssignments,
      storeSales,
      examConfigs,
      studentMarks,
      subjectMarkConfigs,
    ]
  )

  const handleExportExcel = () => {
    if (report.rows.length === 0) return
    const sheetRows = report.rows.map((row) => {
      const obj: Record<string, string | number> = {}
      report.columns.forEach((col) => {
        obj[isBn ? col.labelBn : col.label] = row[col.key] ?? ''
      })
      return obj
    })
    const wb = XLSX.utils.json_to_sheet(sheetRows)
    XLSX.writeFile(wb, `edutech_${category}_report_${today}.xlsx`)
  }

  const handleExportCSV = () => {
    if (report.rows.length === 0) return
    exportReportToCSV(report, `edutech_${category}_report_${today}.csv`, isBn)
  }

  const handlePdfDownload = (opts: GenericPDFOptionsResult) => {
    const bodyHTML = buildReportPrintHTML(report.columns, report.rows, opts)
    openPrintWindow(opts.title, bodyHTML, { css: getReportPrintCSS(opts.orientation) })
    setShowPdfModal(false)
  }

  const tabs: Array<{ id: ReportCategory; labelEn: string; labelBn: string; icon: typeof Users; color: string }> = [
    { id: 'students', labelEn: 'Student Reports', labelBn: 'শিক্ষার্থী রিপোর্ট', icon: Users, color: 'var(--brand)' },
    { id: 'teachers', labelEn: 'Teacher Reports', labelBn: 'শিক্ষক রিপোর্ট', icon: UserCheck, color: 'var(--purple)' },
    { id: 'attendance', labelEn: 'Attendance Reports', labelBn: 'উপস্থিতি রিপোর্ট', icon: CalendarCheck, color: 'var(--teal)' },
    { id: 'finance', labelEn: 'Financial Reports', labelBn: 'আর্থিক রিপোর্ট', icon: Wallet, color: 'var(--green)' },
    { id: 'exams', labelEn: 'Exam Reports', labelBn: 'পরীক্ষা রিপোর্ট', icon: Award, color: 'var(--amber)' },
  ]

  const allowExport = canExport('reports')
  const allowPrint = canPrint('reports')

  return (
    <div className="w-full space-y-5 pb-12">
      {/* Header & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-[1.375rem] font-semibold text-[var(--text-primary)]">
            {isBn ? 'রিপোর্ট ও এক্সপোর্ট সেন্টার' : 'Reports & Export Center'}
          </h1>
          <p className="text-[0.8125rem] text-[var(--text-secondary)] mt-0.5">
            {isBn
              ? 'শিক্ষার্থী, শিক্ষক, উপস্থিতি, আর্থিক ও পরীক্ষার কাস্টম রিপোর্ট তৈরি ও প্রিন্ট করুন'
              : 'Generate, filter, preview, and export live institutional reports'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void syncData()}
            disabled={refreshing}
            className="min-h-[2.125rem] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-medium cursor-pointer"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            <span>{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
          </button>

          {allowExport && (
            <>
              <button
                type="button"
                onClick={handleExportCSV}
                disabled={report.rows.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:border-[var(--brand)] disabled:opacity-50 text-xs font-medium cursor-pointer"
              >
                <Download size={13} />
                <span>CSV</span>
              </button>

              <button
                type="button"
                onClick={handleExportExcel}
                disabled={report.rows.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15 disabled:opacity-50 text-xs font-semibold cursor-pointer"
              >
                <FileSpreadsheet size={14} />
                <span>{isBn ? 'এক্সেল (.xlsx)' : 'Export Excel'}</span>
              </button>
            </>
          )}

          {allowPrint && (
            <button
              type="button"
              onClick={() => setShowPdfModal(true)}
              disabled={report.rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--brand)] text-white hover:opacity-90 disabled:opacity-50 text-xs font-semibold border-none cursor-pointer shadow-xs"
            >
              <FileText size={14} />
              <span>{isBn ? 'PDF / প্রিন্ট' : 'PDF / Print'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Category Tab Navigation */}
      <div className="relative glass rounded-xl border border-[var(--border)] shadow-2xs w-full overflow-hidden">
        <div className="relative flex gap-[0.375rem] p-[0.3125rem] overflow-x-auto scrollbar-hide w-full">
          <div
            ref={sliderRef}
            className="pointer-events-none absolute top-[0.3125rem] bottom-[0.3125rem] rounded-[0.5625rem] [transition:width_300ms_ease-out,transform_300ms_ease-out,background-color_300ms_ease-out] z-0"
            style={{
              background: tabs.find((t) => t.id === category)?.color || 'var(--brand)',
              boxShadow: '0 2px 8px rgba(99,102,241,0.28)',
            }}
          />
          {tabs.map((tab) => {
            const Icon = tab.icon
            const isActive = category === tab.id
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  if (el) tabRefs.current.set(tab.id, el)
                }}
                type="button"
                onClick={() => handleCategoryChange(tab.id)}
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

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {report.summary.map((s) => (
          <div
            key={s.label}
            className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-2xs"
          >
            <div className="text-[0.6875rem] font-medium text-[var(--text-muted)] truncate">{s.label}</div>
            <div
              className="mt-1.5 text-2xl sm:text-[1.75rem] font-extrabold tracking-tight leading-none tabular-nums"
              style={{ color: s.color }}
            >
              {s.value}
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <ReportFilterBar
        isBn={isBn}
        category={category}
        filters={filters}
        onChange={updateFilters}
        classes={classes}
        exams={examConfigs}
      />

      {/* Live Preview Table */}
      <ReportTablePreview
        isBn={isBn}
        report={report}
        page={page}
        perPage={perPage}
        setPage={setPage}
        setPerPage={setPerPage}
      />

      {/* PDF Options Modal */}
      {showPdfModal && (
        <GenericPDFOptionsModal
          columns={report.pdfColumns}
          defaultTitle={report.titleEn}
          defaultTitleBn={report.titleBn}
          recordLabel={report.recordLabelEn}
          recordLabelBn={report.recordLabelBn}
          count={report.rows.length}
          isBn={isBn}
          imageMode="logo"
          previewRenderer={(opts) => buildReportPrintHTML(report.columns, report.rows.slice(0, 15), opts)}
          onClose={() => setShowPdfModal(false)}
          onDownload={handlePdfDownload}
        />
      )}
    </div>
  )
}
