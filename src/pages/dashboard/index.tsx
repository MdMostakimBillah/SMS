import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { GraduationCap } from 'lucide-react'
import { useBn } from '@/hooks/useBn'
import { useAuth } from '@/contexts/AuthContext'
import { usePermission } from '@/hooks/usePermission'
import { useSessionStudents, useAdmissionStore } from '@/store/admissionStore'
import { useTeacherStore } from '@/store/teacherStore'
import { useFeeStore } from '@/store/feeStore'
import { useClassStore } from '@/store/classStore'
import { useExpenseStore } from '@/store/expenseStore'
import { useOthersIncomeStore } from '@/store/othersIncomeStore'
import { useExamStore } from '@/store/examStore'
import { useHRStore } from '@/store/hrStore'
import { useSyllabusStore } from '@/store/syllabusStore'
import { useAssignmentStore } from '@/store/assignmentStore'
import { useOnlineStore } from '@/store/onlineStore'
import { useTodoStore } from '@/store/todoStore'
import { useAttendanceStore } from '@/store/attendanceStore'
import { useMessageStore } from '@/store/messageStore'
import { useSmsStore, DEFAULT_INSTITUTION_BALANCE } from '@/store/smsStore'
import { useStoreStore } from '@/store/storeStore'
import { useInstitutionPaymentStore } from '@/store/institutionPaymentStore'
import { useSuperAdminStore } from '@/store/superAdminStore'
import { useWindowSize } from '@/hooks/useWindowSize'
import { getSlug } from '@/lib/storage'
import { getActiveStorageMode } from '@/lib/storageMode'
import { authApi, type PublicSchool } from '@/lib/api'
import { resolveInstitutionRecord } from '@/lib/institutionResolver'
import gsap from 'gsap'
import { useShallow } from 'zustand/shallow'

import { DashboardSkeleton } from './components/DashboardSkeleton'
import { DashboardHeader } from './components/DashboardHeader'
import { StatsRow } from './components/StatsRow'
import { OverviewStatsCards } from './components/OverviewStatsCards'
import { FinanceCards } from './components/FinanceCards'
import { TodoSection } from './components/TodoSection'
import { MonthlyIncomeProgressChart } from './components/MonthlyIncomeProgressChart'
import { ChartsRow } from './components/ChartsRow'
import { DemographicsRow } from './components/DemographicsRow'
import { ActivityRow } from './components/ActivityRow'
import { AcademicRow } from './components/AcademicRow'
import { CreateTaskModal } from './modals/CreateTaskModal'
import { EmployeeDashboard } from './employee'
import { useDashboardStats, shiftMonthKey } from './hooks/useDashboardStats'

export default function DashboardPage() {
  const isBn = useBn()
  const { role: routeRole } = useParams<{ role?: string }>()
  const { user } = useAuth()
  const { canRead } = usePermission()
  const { isMobile, isTablet } = useWindowSize()
  const containerRef = useRef<HTMLDivElement>(null)

  // Store bindings
  const students = useSessionStudents()
  const teachers = useTeacherStore(useShallow((s) => s.teachers))
  const { payments, structures, generateWaivers } = useFeeStore(
    useShallow((s) => ({
      payments: s.payments,
      structures: s.structures,
      generateWaivers: s.generateWaivers,
    }))
  )
  const { todos, updateTodo, deleteTodo } = useTodoStore(
    useShallow((s) => ({
      todos: s.todos || [],
      updateTodo: s.updateTodo,
      deleteTodo: s.deleteTodo,
    }))
  )
  const attendance = useAttendanceStore((s) => s.attendance)
  const messages = useMessageStore(useShallow((s) => s.messages))
  const institution = useClassStore((s) => s.institution)
  const storeSales = useStoreStore(useShallow((s) => s.sales))
  const expenses = useExpenseStore(useShallow((s) => s.expenses))
  const institutionPayments = useInstitutionPaymentStore(useShallow((s) => s.payments))
  const institutions = useSuperAdminStore((s) => s.institutions) ?? []
  const viewingInstitutionId = useSuperAdminStore((s) => s.viewingInstitutionId)

  // Local state
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(() => Date.now())
  const [syncError, setSyncError] = useState<string | null>(null)
  const [showCreateTask, setShowCreateTask] = useState(false)
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('all')
  const [chartMonth, setChartMonth] = useState<string>(() => new Date().toISOString().slice(0, 7))
  const [fetchedSchool, setFetchedSchool] = useState<PublicSchool | null>(null)

  const storageMode = getActiveStorageMode()
  const isSuperAdminViewing = user?.role === 'super_admin' && Boolean(viewingInstitutionId)
  const viewedInst = isSuperAdminViewing
    ? institutions.find(
        (i) =>
          i.id === viewingInstitutionId ||
          i.slug === viewingInstitutionId ||
          i.subdomain === viewingInstitutionId
      )
    : null
  const schoolSlug =
    (isSuperAdminViewing ? viewedInst?.slug || viewedInst?.subdomain : null) ||
    getSlug() ||
    (typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem('edutech_inst_slug')
      : null) ||
    (isSuperAdminViewing ? viewingInstitutionId : null) ||
    user?.schoolDomain ||
    user?.school?.domain ||
    user?.school?.slug ||
    'edutech'
  const schoolName = user?.schoolName || 'EduTech School'

  const explicitSchoolTarget = useMemo(() => {
    if (user?.role === 'super_admin') {
      return viewingInstitutionId || null
    }
    return (
      getSlug() ||
      (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('edutech_inst_slug') : null) ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('edutech_inst_slug') : null) ||
      user?.schoolDomain ||
      user?.school?.domain ||
      user?.school?.slug ||
      user?.schoolId ||
      null
    )
  }, [user, viewingInstitutionId])

  const currentSchool = useMemo(
    () =>
      resolveInstitutionRecord({
        institutions,
        user,
        viewingInstitutionId,
        schoolSlug,
        eiin: institution?.eiin,
        fetchedSchool,
        fallbackClassInstitution: institution,
      }),
    [institutions, user, viewingInstitutionId, schoolSlug, institution, fetchedSchool]
  )
  const smsLookupKey =
    currentSchool?.id ||
    (institution as { id?: string } | undefined)?.id ||
    explicitSchoolTarget ||
    schoolSlug ||
    institution?.eiin ||
    'inst-default'
  const smsBalance = useSmsStore(
    (s) =>
      s.institutionBalances[smsLookupKey] ||
      s.institutionBalances[schoolSlug] ||
      s.institutionBalances[institution?.eiin || ''] ||
      DEFAULT_INSTITUTION_BALANCE
  )

  // Unified synchronization with Backend & Database / Local PC stores
  const syncDashboardData = useCallback(async () => {
    setIsRefreshing(true)
    setSyncError(null)
    const effectiveSlug =
      getSlug() ||
      (typeof sessionStorage !== 'undefined'
        ? sessionStorage.getItem('edutech_inst_slug')
        : undefined) ||
      undefined

    const refreshSchoolSubscription = async () => {
      if (!explicitSchoolTarget) return
      if (typeof navigator !== 'undefined' && !navigator.onLine) return
      try {
        const res = await authApi.getPublicSchool(explicitSchoolTarget)
        if (res?.school) {
          setFetchedSchool(res.school)
          const classUpdates: Record<string, any> = {}
          if (res.school.expiresAt !== undefined) classUpdates.expiresAt = res.school.expiresAt || null
          if (res.school.status) classUpdates.status = res.school.status
          if (Object.keys(classUpdates).length > 0) {
            useClassStore.getState().updateInstitution(classUpdates)
          }
          const existing = useSuperAdminStore
            .getState()
            .institutions.find(
              (i) =>
                i.id === res.school!.id ||
                i.slug === (res.school!.slug || res.school!.domain) ||
                i.subdomain === res.school!.domain
            )
          if (existing) {
            useSuperAdminStore.getState().updateInstitution(existing.id, {
              expiresAt: res.school.expiresAt ?? null,
              ...(res.school.status ? { status: res.school.status as any } : {}),
            })
          }
        }
      } catch {
        // Offline or unreachable — preserve cached subscription state
      }
    }

    try {
      await Promise.allSettled([
        useAdmissionStore.getState().syncFromServer(),
        useTeacherStore.getState().syncFromServer(),
        useFeeStore.getState().syncFromServer(effectiveSlug),
        useClassStore.getState().syncFromServer(effectiveSlug),
        useExpenseStore.getState().syncFromServer(effectiveSlug),
        useOthersIncomeStore.getState().syncFromServer(effectiveSlug),
        useExamStore.getState().syncFromServer(effectiveSlug),
        useHRStore.getState().syncFromServer(effectiveSlug),
        useSyllabusStore.getState().syncFromServer(effectiveSlug),
        useAssignmentStore.getState().syncFromServer(effectiveSlug),
        useOnlineStore.getState().syncFromServer(effectiveSlug),
        useAttendanceStore.getState().syncFromServer(effectiveSlug),
        useStoreStore.getState().syncFromServer(effectiveSlug),
        useInstitutionPaymentStore.getState().syncFromServer(effectiveSlug),
        useTodoStore.getState().syncFromServer(effectiveSlug),
        useMessageStore.getState().syncFromServer(effectiveSlug),
        useSmsStore.getState().fetchInstitutionBalance(effectiveSlug || explicitSchoolTarget || undefined),
        refreshSchoolSubscription(),
      ])
      setLastSyncAt(Date.now())
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Sync note')
    } finally {
      setIsRefreshing(false)
      setIsLoading(false)
    }
  }, [explicitSchoolTarget])

  useEffect(() => {
    void syncDashboardData()
  }, [syncDashboardData])

  // GSAP animation
  useEffect(() => {
    if (isLoading || !containerRef.current) return
    const cards = containerRef.current.querySelectorAll('.gsap-fade-up')
    gsap.fromTo(
      cards,
      { opacity: 0, y: 12 },
      { opacity: 1, y: 0, duration: 0.5, stagger: 0.05, ease: 'power2.out' }
    )
  }, [isLoading])

  // Computed metrics and distributions
  const {
    totalStudents,
    approvedStudents,
    pendingStudents,
    maleStudents,
    femaleStudents,
    totalTeachers,
    activeTeachers,
    maleTeachers,
    femaleTeachers,
    totalTeacherSalary,
    teacherStats,
    teacherAttendanceToday,
    messageStats,
    todayStudentBirthdays,
    todayTeacherBirthdays,
    classDist,
    statusData,
    weeklyTrend,
    financeStats,
    monthlyIncomeProgress,
    recentStudents,
    topStudentsList,
    softwareLastPaymentDate,
    subscriptionStatus,
  } = useDashboardStats({
    students,
    teachers,
    payments,
    structures,
    generateWaivers,
    isBn,
    attendance,
    messages,
    smsRemaining: smsBalance.remaining,
    storeSales,
    expenses,
    selectedMonth: chartMonth,
    institutionPayments,
    currentSchoolId: currentSchool?.id || user?.schoolId,
    currentSchoolSlug: currentSchool?.slug || schoolSlug,
    currentSchoolEiin: currentSchool?.eiin || institution?.eiin,
    institutionInfo: currentSchool,
  })

  const col4 = isMobile ? '1fr 1fr' : isTablet ? 'repeat(2,1fr)' : 'repeat(4,1fr)'
  const col3 = isMobile ? '1fr' : isTablet ? '1fr 1fr' : 'repeat(3,1fr)'
  const col2 = isMobile ? '1fr' : '1fr 1fr'
  const gap = isMobile ? '0.625rem' : '0.875rem'

  const cardStyle: React.CSSProperties = {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: '0.75rem',
    padding: isMobile ? '0.875rem' : '1rem',
    boxShadow: 'var(--shadow-xs)',
  }

  const sectionHead = (_color?: string) => (
    <div
      style={{
        width: '0.1875rem',
        height: '0.875rem',
        background: 'var(--brand)',
        borderRadius: '0.125rem',
        flexShrink: 0,
      }}
    />
  )

  if (isLoading) return <DashboardSkeleton />

  const isEmployeeView = Boolean(
    (user && !['admin', 'school_admin', 'super_admin', 'student', 'parent', 'guardian'].includes(user.role)) ||
    (isSuperAdminViewing && routeRole && !['admin', 'student', 'guardian'].includes(routeRole))
  )

  if (isEmployeeView && user) {
    return (
      <>
        <EmployeeDashboard
          isBn={isBn}
          user={user}
          storageMode={storageMode}
          isRefreshing={isRefreshing}
          lastSyncAt={lastSyncAt}
          syncError={syncError}
          schoolSlug={schoolSlug}
          schoolName={schoolName}
          isSuperAdminViewing={isSuperAdminViewing}
          viewingRole={routeRole}
          onRefresh={() => void syncDashboardData()}
          onAddNewTask={() => setShowCreateTask(true)}
        />
        {showCreateTask && <CreateTaskModal onClose={() => setShowCreateTask(false)} />}
      </>
    )
  }

  const hasAnySection =
    canRead('students') ||
    canRead('teachers') ||
    canRead('finance') ||
    canRead('exams') ||
    canRead('attendance') ||
    canRead('classes')

  if (!hasAnySection) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '60vh',
          gap: '1rem',
        }}
      >
        <div
          style={{
            width: '4rem',
            height: '4rem',
            borderRadius: '1rem',
            background: 'var(--brand-light)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <GraduationCap size={28} style={{ color: 'var(--brand)' }} />
        </div>
        <h2 style={{ fontSize: '1.125rem', fontWeight: 600, color: 'var(--text-primary)' }}>
          {isBn ? 'স্বাগতম' : 'Welcome'}
        </h2>
        <p
          style={{
            fontSize: '0.8125rem',
            color: 'var(--text-secondary)',
            textAlign: 'center',
            maxWidth: '24rem',
          }}
        >
          {isBn
            ? 'আপনার ভূমিকার জন্য কোনো ড্যাশবোর্ড ডেটা উপলব্ধ নেই। মেনু থেকে আপনার অনুমোদিত পৃষ্ঠাগুলো অ্যাক্সেস করুন।'
            : 'No dashboard data is available for your role. Access your authorized pages from the menu.'}
        </p>
      </div>
    )
  }

  return (
    <div ref={containerRef} style={{ display: 'flex', flexDirection: 'column', gap }}>
      {/* Header with DB Status, Sync Button, Export Menu, and Add Task */}
      <DashboardHeader
        isBn={isBn}
        isMobile={isMobile}
        userName={user?.name || ''}
        storageMode={storageMode}
        isRefreshing={isRefreshing}
        lastSyncAt={lastSyncAt}
        syncError={syncError}
        schoolSlug={schoolSlug}
        schoolName={schoolName}
        onRefresh={() => void syncDashboardData()}
        onAddNewTask={() => setShowCreateTask(true)}
      />

      {/* Main KPI Stats */}
      <StatsRow
        isBn={isBn}
        isMobile={isMobile}
        totalStudents={totalStudents}
        approvedStudents={approvedStudents}
        maleStudents={maleStudents}
        femaleStudents={femaleStudents}
        totalTeacherSalary={totalTeacherSalary}
        canReadStudents={canRead('students')}
        canReadTeachers={canRead('teachers')}
        col4={col4}
        gap={gap}
      />

      {/* Teacher Quantity & Today Attendance KPIs */}
      <OverviewStatsCards
        isBn={isBn}
        isMobile={isMobile}
        isTablet={isTablet}
        section="teachers"
        totalTeachers={totalTeachers}
        maleTeachers={maleTeachers}
        femaleTeachers={femaleTeachers}
        teacherAttendanceToday={teacherAttendanceToday}
        messageStats={messageStats}
        todayStudentBirthdays={todayStudentBirthdays}
        todayTeacherBirthdays={todayTeacherBirthdays}
        canReadTeachers={canRead('teachers')}
        canReadAttendance={canRead('attendance')}
        canReadMessages={canRead('messages')}
        canReadStudents={canRead('students')}
        col4={col4}
        col3={col3}
        gap={gap}
      />

      {/* Financial Overview Cards */}
      <FinanceCards
        isBn={isBn}
        isMobile={isMobile}
        stats={financeStats}
        canReadFinance={canRead('finance')}
        col4={col4}
        gap={gap}
      />

      {/* Messages, Birthdays & Software Payment KPIs */}
      <OverviewStatsCards
        isBn={isBn}
        isMobile={isMobile}
        isTablet={isTablet}
        section="engagement"
        totalTeachers={totalTeachers}
        maleTeachers={maleTeachers}
        femaleTeachers={femaleTeachers}
        teacherAttendanceToday={teacherAttendanceToday}
        messageStats={messageStats}
        todayStudentBirthdays={todayStudentBirthdays}
        todayTeacherBirthdays={todayTeacherBirthdays}
        softwareLastPaymentDate={softwareLastPaymentDate}
        subscriptionStatus={subscriptionStatus}
        canReadTeachers={canRead('teachers')}
        canReadAttendance={canRead('attendance')}
        canReadMessages={canRead('messages')}
        canReadStudents={canRead('students')}
        canReadSettings={canRead('settings') || canRead('finance')}
        col4={col4}
        col3={col3}
        gap={gap}
      />

      {/* Tasks / Todos with Staff Filter and Quick Actions */}
      <TodoSection
        isBn={isBn}
        todos={todos}
        teachers={teachers}
        selectedTeacherId={selectedTeacherId}
        setSelectedTeacherId={setSelectedTeacherId}
        updateTodo={updateTodo}
        deleteTodo={deleteTodo}
        cardStyle={cardStyle}
        sectionHead={sectionHead}
        col2={col2}
        gap={gap}
      />

      {/* Full-Width Today & Monthly Daily Collection Progress Graph */}
      <MonthlyIncomeProgressChart
        isBn={isBn}
        isMobile={isMobile}
        canReadFinance={canRead('finance')}
        progress={monthlyIncomeProgress}
        cardStyle={cardStyle}
        sectionHead={sectionHead}
        onPrevMonth={() => setChartMonth((m) => shiftMonthKey(m, -1))}
        onNextMonth={() => setChartMonth((m) => shiftMonthKey(m, 1))}
      />

      {/* Visual Analytics Charts */}
      <ChartsRow
        isBn={isBn}
        isMobile={isMobile}
        weeklyTrend={weeklyTrend}
        classDist={classDist}
        statusData={statusData}
        cardStyle={cardStyle}
        sectionHead={sectionHead}
        col3={col3}
        gap={gap}
      />

      {/* Demographics & Quick Metrics */}
      <DemographicsRow
        isBn={isBn}
        totalStudents={totalStudents}
        maleStudents={maleStudents}
        femaleStudents={femaleStudents}
        totalTeachers={totalTeachers}
        teacherStats={teacherStats}
        approvedStudents={approvedStudents}
        pendingStudents={pendingStudents}
        cardStyle={cardStyle}
        sectionHead={sectionHead}
        col3={col3}
        gap={gap}
      />

      {/* Recent Admissions & Events */}
      <ActivityRow
        isBn={isBn}
        recentStudents={recentStudents}
        cardStyle={cardStyle}
        sectionHead={sectionHead}
        col2={col2}
        gap={gap}
      />

      {/* Academic Highlights & Top Students */}
      <AcademicRow
        isBn={isBn}
        topStudentsList={topStudentsList}
        totalStudents={totalStudents}
        approvedStudents={approvedStudents}
        totalTeachers={totalTeachers}
        activeTeachers={activeTeachers}
        cardStyle={cardStyle}
        sectionHead={sectionHead}
        col2={col2}
        gap={gap}
      />

      {showCreateTask && <CreateTaskModal onClose={() => setShowCreateTask(false)} />}
    </div>
  )
}
