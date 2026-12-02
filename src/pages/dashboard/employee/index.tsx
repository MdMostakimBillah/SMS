import React, { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarCheck, CheckCircle2, TrendingUp, BookOpen } from 'lucide-react'
import { useAuth, type User } from '@/contexts/AuthContext'
import { usePermission } from '@/hooks/usePermission'
import { useSubdomain } from '@/hooks/useSubdomain'
import { useWindowSize } from '@/hooks/useWindowSize'
import { useTeacherStore } from '@/store/teacherStore'
import { useClassStore } from '@/store/classStore'
import { useAttendanceStore } from '@/store/attendanceStore'
import { useAssignmentStore } from '@/store/assignmentStore'
import { useHRStore } from '@/store/hrStore'
import { useUserAccountStore } from '@/store/userAccountStore'
import { useSuperAdminStore } from '@/store/superAdminStore'
import { getNavBase, getSuperAdminViewNavBase } from '@/lib/navUtils'
import { PERMISSION_TREE } from '@/lib/permissionConfig'
import { toBnNum } from '@/lib/i18n'
import { DashboardHeader } from '../components/DashboardHeader'
import { EmployeeProfileCard } from './components/EmployeeProfileCard'
import { EmployeeAttendanceCharts } from './components/EmployeeAttendanceCharts'
import { EmployeePerformanceSection, type AuthorizedModuleItem } from './components/EmployeePerformanceSection'
import { EmployeeChangePasswordModal } from './modals/EmployeeChangePasswordModal'
import {
  computeEmployeeAttendanceMetrics,
  computeEmployeePerformanceMetrics,
  type AttendancePeriod,
} from './utils/employeeDashboardMetrics'

interface Props {
  isBn: boolean
  user: User
  storageMode: 'cloud' | 'local_computer' | 'local_server'
  isRefreshing: boolean
  lastSyncAt: number | null
  syncError: string | null
  schoolSlug: string
  schoolName: string
  isSuperAdminViewing?: boolean
  viewingRole?: string
  onRefresh: () => void
  onAddNewTask: () => void
}

const MODULE_ROUTES: Record<string, string> = {
  students: '/students',
  teachers: '/teachers',
  classes: '/classes',
  attendance: '/attendance',
  exams: '/exams',
  syllabus: '/syllabus',
  assignments: '/assignments',
  online: '/online',
  finance: '/finance',
  payroll: '/payroll',
  hr: '/hr',
  store: '/store',
  accounting: '/accounting-report',
  library: '/library',
  transport: '/transport',
  hostel: '/hostel',
  messages: '/messages',
  notice: '/notice',
  notifications: '/notifications',
  analytics: '/analytics',
  reports: '/reports',
}

export const EmployeeDashboard = React.memo(function EmployeeDashboard({
  isBn,
  user,
  storageMode,
  isRefreshing,
  lastSyncAt,
  syncError,
  schoolSlug,
  schoolName,
  isSuperAdminViewing = false,
  viewingRole,
  onRefresh,
  onAddNewTask,
}: Props) {
  const navigate = useNavigate()
  const { isMobile } = useWindowSize()
  const { resolved } = useSubdomain()
  const { canRead, canCreate, canEdit, canDelete, canExport, canPrint, canManage, role: permRole, staff } = usePermission()
  const viewingInstitutionId = useSuperAdminStore((s) => s.viewingInstitutionId)

  const teachers = useTeacherStore((s) => s.teachers)
  const departments = useTeacherStore((s) => s.departments)
  const subjects = useTeacherStore((s) => s.subjects)
  const attendance = useAttendanceStore((s) => s.attendance)
  const classes = useClassStore((s) => s.classes)
  const routines = useClassStore((s) => s.routines)
  const assignments = useAssignmentStore((s) => s.assignments)
  const homeworkRecords = useHRStore((s) => s.homeworkRecords)
  const dailyReports = useHRStore((s) => s.dailyReports)
  const increments = useHRStore((s) => s.increments)
  const bonuses = useHRStore((s) => s.bonuses)
  const promotions = useHRStore((s) => s.promotions)
  const recommendations = useHRStore((s) => s.recommendations)
  const accounts = useUserAccountStore((s) => s.accounts)

  const [period, setPeriod] = useState<AttendancePeriod>('30d')
  const [showChangePwModal, setShowChangePwModal] = useState(false)

  const { user: authUser } = useAuth()
  const activeUser = authUser || user

  const navBase = useMemo(() => {
    if (isSuperAdminViewing && viewingInstitutionId) {
      return getSuperAdminViewNavBase(activeUser, viewingRole || 'teacher')
    }
    return getNavBase(activeUser, resolved) || `/i/${schoolSlug}/teacher`
  }, [isSuperAdminViewing, viewingInstitutionId, activeUser, viewingRole, resolved, schoolSlug])

  // Match the logged-in employee's teacher record
  const currentTeacher = useMemo(() => {
    const matched = teachers.find(
      (t) =>
        (activeUser.staffId && t.id === activeUser.staffId) ||
        (activeUser.studentId && t.id === activeUser.studentId) ||
        t.id === activeUser.id ||
        (activeUser.email && t.email && t.email.toLowerCase() === activeUser.email.toLowerCase())
    )
    if (matched) return matched
    if (isSuperAdminViewing && teachers.length > 0) return teachers[0]
    return undefined
  }, [teachers, activeUser, isSuperAdminViewing])

  const employeeId = currentTeacher?.id || activeUser.staffId || activeUser.studentId || staff?.staffId || activeUser.id

  const department = useMemo(
    () => (currentTeacher ? departments.find((d) => d.id === currentTeacher.departmentId) : undefined),
    [currentTeacher, departments]
  )

  const employeeAccount = useMemo(
    () =>
      accounts.find(
        (a) =>
          a.id === activeUser.id ||
          (employeeId && (a.staffId === employeeId || a.studentId === employeeId || a.username === employeeId))
      ),
    [accounts, activeUser.id, employeeId]
  )

  const attMetrics = useMemo(
    () =>
      computeEmployeeAttendanceMetrics({
        employeeId,
        shiftInTime: currentTeacher?.inTime,
        attendance,
        period,
        isBn,
      }),
    [employeeId, currentTeacher?.inTime, attendance, period, isBn]
  )

  const perfMetrics = useMemo(
    () =>
      computeEmployeePerformanceMetrics({
        employeeId,
        teacher: currentTeacher,
        attendanceRate: attMetrics.attendanceRate,
        routines,
        classes,
        subjects,
        assignments,
        homeworkRecords,
        dailyReports,
        increments,
        bonuses,
        promotions,
        recommendations,
        isBn,
      }),
    [
      employeeId,
      currentTeacher,
      attMetrics.attendanceRate,
      routines,
      classes,
      subjects,
      assignments,
      homeworkRecords,
      dailyReports,
      increments,
      bonuses,
      promotions,
      recommendations,
      isBn,
    ]
  )

  const authorizedModules = useMemo<AuthorizedModuleItem[]>(() => {
    const items: AuthorizedModuleItem[] = []
    for (const node of PERMISSION_TREE) {
      const route = MODULE_ROUTES[node.key]
      if (!route) continue
      if (!canRead(node.key)) continue

      const actions: string[] = ['View']
      const checkKeys = node.children?.length
        ? node.children.map((c) => `${node.key}.${c.key}`)
        : [node.key]
      if (checkKeys.some((k) => canCreate(k))) actions.push('Create')
      if (checkKeys.some((k) => canEdit(k))) actions.push('Edit')
      if (checkKeys.some((k) => canDelete(k))) actions.push('Delete')
      if (checkKeys.some((k) => canManage(k))) actions.push('Manage')
      if (checkKeys.some((k) => canExport(k))) actions.push('Export')
      if (checkKeys.some((k) => canPrint(k))) actions.push('Print')

      items.push({
        key: node.key,
        path: route,
        label: node.label,
        labelBn: node.labelBn,
        actions: Array.from(new Set(actions)),
      })
    }
    return items
  }, [canRead, canCreate, canEdit, canDelete, canManage, canExport, canPrint])

  const num = (v: number | string) => (isBn ? toBnNum(v) : String(v))

  const kpiCards = [
    {
      label: isBn ? 'উপস্থিতির হার' : 'Attendance Rate',
      value: `${num(attMetrics.attendanceRate)}%`,
      sub: isBn ? `${num(attMetrics.presentDays)}/${num(attMetrics.totalWorkingDays)} দিন` : `${attMetrics.presentDays}/${attMetrics.totalWorkingDays} days`,
      icon: CalendarCheck,
      color: 'var(--brand)',
      bg: 'var(--brand-light)',
    },
    {
      label: isBn ? 'সময়মতো উপস্থিত' : 'On-Time Rate',
      value: `${num(attMetrics.punctualityRate)}%`,
      sub: isBn ? `${num(attMetrics.lateDays)} দিন বিলম্বে` : `${attMetrics.lateDays} late arrivals`,
      icon: CheckCircle2,
      color: 'var(--green)',
      bg: 'var(--green-light)',
    },
    {
      label: isBn ? 'কর্মদক্ষতা স্কোর' : 'Performance Score',
      value: `${num(perfMetrics.compositeScore)}%`,
      sub: isBn ? 'সামগ্রিক মূল্যায়ন' : 'Composite index',
      icon: TrendingUp,
      color: 'var(--purple)',
      bg: 'var(--purple-light)',
    },
    {
      label: isBn ? 'সাপ্তাহিক ক্লাস' : 'Weekly Classes',
      value: num(perfMetrics.totalWeeklyClasses),
      sub: isBn ? `${num(authorizedModules.length)} টি অনুমোদিত মডিউল` : `${authorizedModules.length} authorized modules`,
      icon: BookOpen,
      color: 'var(--amber)',
      bg: 'var(--amber-light)',
    },
  ]

  return (
    <div className="space-y-4 pb-8">
      <DashboardHeader
        isBn={isBn}
        isMobile={isMobile}
        userName={currentTeacher ? (isBn ? currentTeacher.nameBn || currentTeacher.nameEn : currentTeacher.nameEn) : (activeUser.name || '')}
        storageMode={storageMode}
        isRefreshing={isRefreshing}
        lastSyncAt={lastSyncAt}
        syncError={syncError}
        schoolSlug={schoolSlug}
        schoolName={schoolName}
        onRefresh={onRefresh}
        onAddNewTask={onAddNewTask}
      />

      {/* Main 2-column Employee Layout: Dashboard Data (Left) + Profile Card (Right Side) */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_21rem] gap-4 items-start">
        {/* Left Main Column */}
        <div className="min-w-0 space-y-4">
          {/* 4 Hero KPI Cards */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
            {kpiCards.map((card) => {
              const Icon = card.icon
              return (
                <div
                  key={card.label}
                  className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-3.5 sm:p-4 shadow-xs flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[0.6875rem] font-medium text-[var(--text-muted)] truncate">
                      {card.label}
                    </div>
                    <div className="text-[1.375rem] sm:text-[1.5rem] font-bold text-[var(--text-primary)] leading-tight mt-0.5">
                      {card.value}
                    </div>
                    <div className="text-[0.6875rem] text-[var(--text-secondary)] truncate mt-0.5">
                      {card.sub}
                    </div>
                  </div>
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                    style={{ background: card.bg, color: card.color }}
                  >
                    <Icon size={18} />
                  </div>
                </div>
              )
            })}
          </div>

          {/* Employee Attendance Graphs & Logs */}
          <EmployeeAttendanceCharts
            isBn={isBn}
            period={period}
            onPeriodChange={setPeriod}
            metrics={attMetrics}
          />

          {/* Employee Performance Charts, Class Schedule, HR Milestones & Authorized Modules */}
          <EmployeePerformanceSection
            isBn={isBn}
            navBase={navBase}
            performance={perfMetrics}
            authorizedModules={authorizedModules}
          />
        </div>

        {/* Right Side Column: Employee Profile Card */}
        <EmployeeProfileCard
          isBn={isBn}
          user={activeUser}
          teacher={currentTeacher}
          department={department}
          subjects={subjects}
          account={employeeAccount}
          role={permRole}
          permittedModuleCount={authorizedModules.length}
          onChangePassword={() => setShowChangePwModal(true)}
          onOpenSettings={() => navigate(`${navBase}/settings?panel=email-password&tab=password`)}
        />
      </div>

      {showChangePwModal && (
        <EmployeeChangePasswordModal
          isBn={isBn}
          accountId={employeeAccount?.id}
          onClose={() => setShowChangePwModal(false)}
        />
      )}
    </div>
  )
})
