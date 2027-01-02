import { Suspense } from 'react'
import { Routes, Route, Navigate, useLocation } from '@/lib/router'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { RouteLoadingTracker } from '@/components/ui/RouteLoadingTracker'
import { UpdateToast } from '@/components/ui/UpdateToast'
import { AuthProvider } from '@/contexts/AuthContext'
import { ProtectedRoute, RoleProtectedRoute, ViewingRoute } from '@/components/ProtectedRoute'
import { AuthRoute } from '@/components/AuthRoute'
import { DashboardRoute } from '@/components/DashboardRoute'
import { UnknownRoute } from '@/components/UnknownRoute'
import { useSubdomain } from '@/hooks/useSubdomain'
import { lazyWithRetry } from '@/lib/lazyWithRetry'
import { BrandLoadingScreen } from '@/components/ui/BrandLoadingScreen'
import { DashboardSkeleton } from '@/pages/dashboard/components/DashboardSkeleton'
import {
  AccountingReportSkeleton,
  AdmissionPageSkeleton,
  AnalyticsPageSkeleton,
  AssignmentsPageSkeleton,
  AttendancePageSkeleton,
  ClassesPageSkeleton,
  DetailPageSkeleton,
  ExamDashboardSkeleton,
  ExamStepSkeleton,
  FinancePageSkeleton,
  FormPageSkeleton,
  HostelPageSkeleton,
  HRPageSkeleton,
  IdCardsPageSkeleton,
  LedgerPageSkeleton,
  LibraryPageSkeleton,
  MessagesPageSkeleton,
  NoticeBoardPageSkeleton,
  NotificationsPageSkeleton,
  OnlinePageSkeleton,
  PayrollPageSkeleton,
  PortalPageSkeleton,
  ReportsPageSkeleton,
  SettingsPageSkeleton,
  StorePageSkeleton,
  StudentsHubSkeleton,
  SuperAdminPageSkeleton,
  SyllabusPageSkeleton,
  TablePageSkeleton,
  TeachersHubSkeleton,
  TransportPageSkeleton,
} from '@/components/ui/PageSkeletons'
import { LOGIN_PATH, LOGIN_ROUTE } from '@/lib/constants'

const AppLayout = lazyWithRetry(() => import('@/components/layouts/AppLayout'))
const LoginPage = lazyWithRetry(() => import('@/pages/auth/LoginPage'))
const InstitutionRegister = lazyWithRetry(() => import('@/pages/auth/InstitutionRegister'))
const InstitutionLoginRoute = lazyWithRetry(() => import('@/pages/auth/InstitutionLoginRoute'))
const InstitutionLanding = lazyWithRetry(() => import('@/pages/institution/InstitutionLanding'))
const DashboardPage = lazyWithRetry(() => import('@/pages/dashboard'))
const SuperAdminPage = lazyWithRetry(() => import('@/pages/super-admin'))
const StudentsPage = lazyWithRetry(() => import('@/pages/students'))
const StudentAdmission = lazyWithRetry(() => import('@/pages/students/admission'))
const AllStudentsPage = lazyWithRetry(() => import('@/pages/students/all'))
const UpdateStudentPage = lazyWithRetry(() => import('@/pages/students/update'))
const BulkUpdatePage = lazyWithRetry(() => import('@/pages/students/bulk-update'))
const IDCardsPage = lazyWithRetry(() => import('@/pages/students/id-cards'))
const PromotionPage = lazyWithRetry(() => import('@/pages/students/promotion'))
const TeachersPage = lazyWithRetry(() => import('@/pages/teachers'))
const AddTeacherPage = lazyWithRetry(() => import('@/pages/teachers/add'))
const AllTeachersPage = lazyWithRetry(() => import('@/pages/teachers/all'))
const TeacherDetailPage = lazyWithRetry(() => import('@/pages/teachers/all/[id]'))
const EditTeacherPage = lazyWithRetry(() => import('@/pages/teachers/edit/[id]'))
const DepartmentsPage = lazyWithRetry(() => import('@/pages/teachers/departments'))
const SubjectsPage = lazyWithRetry(() => import('@/pages/teachers/subjects'))
const TeacherBulkUpdatePage = lazyWithRetry(() => import('@/pages/teachers/bulk-update'))
const DesignationsPage = lazyWithRetry(() => import('@/pages/teachers/designations'))
const PayrollPage = lazyWithRetry(() => import('@/pages/payroll'))
const ClassesPage = lazyWithRetry(() => import('@/pages/classes'))
const HRPage = lazyWithRetry(() => import('@/pages/hr'))
const AttendancePage = lazyWithRetry(() => import('@/pages/attendance'))
const ExamDashboard = lazyWithRetry(() => import('@/pages/exams/index'))
const Step1Planning = lazyWithRetry(() => import('@/pages/exams/step1'))
const Step2Schedule = lazyWithRetry(() => import('@/pages/exams/step2'))
const Step3Evaluation = lazyWithRetry(() => import('@/pages/exams/step3'))
const Step4Results = lazyWithRetry(() => import('@/pages/exams/step4'))
const Step5Marksheet = lazyWithRetry(() => import('@/pages/exams/step5'))
const OMRSheetPage = lazyWithRetry(() => import('@/pages/exams/omr'))
const SyllabusPage = lazyWithRetry(() => import('@/pages/syllabus'))
const AssignmentsPage = lazyWithRetry(() => import('@/pages/assignments'))
const OnlineClassesPage = lazyWithRetry(() => import('@/pages/online'))
const FinancePage = lazyWithRetry(() => import('@/pages/finance'))
const StorePage = lazyWithRetry(() => import('@/pages/store'))
const TransportPage = lazyWithRetry(() => import('@/pages/transport'))
const HostelPage = lazyWithRetry(() => import('@/pages/hostel'))
const LibraryPage = lazyWithRetry(() => import('@/pages/library'))
const OthersIncomePage = lazyWithRetry(() => import('@/pages/others-income'))
const ExpensesManagementPage = lazyWithRetry(() => import('@/pages/expenses'))
const AccountingReportPage = lazyWithRetry(() => import('@/pages/accounting-report'))
const MessagesPage = lazyWithRetry(() => import('@/pages/messages'))
const NoticeBoardPage = lazyWithRetry(() => import('@/pages/notice'))
const NotificationsPage = lazyWithRetry(() => import('@/pages/notifications'))
const ParentPortalPage = lazyWithRetry(() => import('@/pages/parent-portal'))
const StudentPortalPage = lazyWithRetry(() => import('@/pages/student-portal'))
const AnalyticsPage = lazyWithRetry(() => import('@/pages/analytics'))
const ReportsPage = lazyWithRetry(() => import('@/pages/reports'))
const SuperAdminPaymentsPage = lazyWithRetry(() => import('@/pages/super-admin/PaymentsPage'))
const SuperAdminAccountsPage = lazyWithRetry(() => import('@/pages/super-admin/accounts'))
const SettingsPage = lazyWithRetry(() => import('@/pages/settings'))

const F = ({ children }: { children: React.ReactNode }) => (
  <ErrorBoundary><Suspense fallback={<BrandLoadingScreen />}>{children}</Suspense></ErrorBoundary>
)

/**
 * Inline boundary for routes rendered inside AppLayout's <Outlet /> so lazy-chunk
 * loading renders inside the content area with a page-specific skeleton and never
 * blanks the Sidebar/Topbar.
 */
function P({ children, fallback }: { children: React.ReactNode; fallback: React.ReactNode }) {
  const { pathname } = useLocation()
  return (
    <ErrorBoundary resetKey={pathname}>
      <Suspense fallback={fallback}>{children}</Suspense>
    </ErrorBoundary>
  )
}

function renderModuleRoutes(prefix: string) {
  return (
    <>
      <Route path={`${prefix}/dashboard`} element={<P fallback={<DashboardSkeleton />}><DashboardPage /></P>} />
      <Route path={`${prefix}/students`} element={<P fallback={<StudentsHubSkeleton />}><StudentsPage /></P>} />
      <Route path={`${prefix}/students/admission`} element={<P fallback={<AdmissionPageSkeleton />}><StudentAdmission /></P>} />
      <Route path={`${prefix}/students/all`} element={<P fallback={<TablePageSkeleton label="Loading students" columns={8} rows={8} actions={2} filters={4} />}><AllStudentsPage /></P>} />
      <Route path={`${prefix}/students/update`} element={<P fallback={<FormPageSkeleton label="Loading student update" hasSearch fields={6} />}><UpdateStudentPage /></P>} />
      <Route path={`${prefix}/students/bulk-update`} element={<P fallback={<TablePageSkeleton label="Loading bulk update" columns={6} rows={8} actions={1} filters={3} hasBanner />}><BulkUpdatePage /></P>} />
      <Route path={`${prefix}/students/id-cards`} element={<P fallback={<IdCardsPageSkeleton />}><IDCardsPage /></P>} />
      <Route path={`${prefix}/students/promotion`} element={<P fallback={<TablePageSkeleton label="Loading promotion" columns={5} rows={8} actions={1} filters={3} hasBanner />}><PromotionPage /></P>} />
      <Route path={`${prefix}/teachers`} element={<P fallback={<TeachersHubSkeleton />}><TeachersPage /></P>} />
      <Route path={`${prefix}/teachers/add`} element={<P fallback={<FormPageSkeleton label="Loading add teacher" fields={6} />}><AddTeacherPage /></P>} />
      <Route path={`${prefix}/teachers/all`} element={<P fallback={<TablePageSkeleton label="Loading teachers" columns={7} rows={8} actions={2} filters={3} />}><AllTeachersPage /></P>} />
      <Route path={`${prefix}/teachers/all/:id`} element={<P fallback={<DetailPageSkeleton />}><TeacherDetailPage /></P>} />
      <Route path={`${prefix}/teachers/edit/:id`} element={<P fallback={<FormPageSkeleton label="Loading edit teacher" fields={6} />}><EditTeacherPage /></P>} />
      <Route path={`${prefix}/teachers/bulk-update`} element={<P fallback={<TablePageSkeleton label="Loading teacher bulk update" columns={6} rows={6} actions={1} filters={3} hasBanner />}><TeacherBulkUpdatePage /></P>} />
      <Route path={`${prefix}/teachers/departments`} element={<P fallback={<TablePageSkeleton label="Loading departments" columns={4} rows={5} actions={1} filters={1} />}><DepartmentsPage /></P>} />
      <Route path={`${prefix}/teachers/subjects`} element={<P fallback={<TablePageSkeleton label="Loading subjects" columns={6} rows={6} actions={1} filters={2} />}><SubjectsPage /></P>} />
      <Route path={`${prefix}/teachers/designations`} element={<P fallback={<TablePageSkeleton label="Loading designations" columns={5} rows={5} actions={1} filters={1} />}><DesignationsPage /></P>} />
      <Route path={`${prefix}/classes`} element={<P fallback={<ClassesPageSkeleton />}><ClassesPage /></P>} />
      <Route path={`${prefix}/hr`} element={<P fallback={<HRPageSkeleton />}><HRPage /></P>} />
      <Route path={`${prefix}/attendance`} element={<P fallback={<AttendancePageSkeleton />}><AttendancePage /></P>} />
      <Route path={`${prefix}/exams`} element={<P fallback={<ExamDashboardSkeleton />}><ExamDashboard /></P>} />
      <Route path={`${prefix}/exams/planning`} element={<P fallback={<ExamStepSkeleton step="planning" />}><Step1Planning /></P>} />
      <Route path={`${prefix}/exams/scheduling`} element={<P fallback={<ExamStepSkeleton step="scheduling" />}><Step2Schedule /></P>} />
      <Route path={`${prefix}/exams/evaluation`} element={<P fallback={<ExamStepSkeleton step="evaluation" />}><Step3Evaluation /></P>} />
      <Route path={`${prefix}/exams/results`} element={<P fallback={<ExamStepSkeleton step="results" />}><Step4Results /></P>} />
      <Route path={`${prefix}/exams/marksheet`} element={<P fallback={<ExamStepSkeleton step="marksheet" />}><Step5Marksheet /></P>} />
      <Route path={`${prefix}/exams/omr`} element={<P fallback={<ExamStepSkeleton step="omr" />}><OMRSheetPage /></P>} />
      <Route path={`${prefix}/syllabus`} element={<P fallback={<SyllabusPageSkeleton />}><SyllabusPage /></P>} />
      <Route path={`${prefix}/assignments`} element={<P fallback={<AssignmentsPageSkeleton />}><AssignmentsPage /></P>} />
      <Route path={`${prefix}/online`} element={<P fallback={<OnlinePageSkeleton />}><OnlineClassesPage /></P>} />
      <Route path={`${prefix}/finance`} element={<P fallback={<FinancePageSkeleton />}><FinancePage /></P>} />
      <Route path={`${prefix}/payroll`} element={<P fallback={<PayrollPageSkeleton />}><PayrollPage /></P>} />
      <Route path={`${prefix}/store`} element={<P fallback={<StorePageSkeleton />}><StorePage /></P>} />
      <Route path={`${prefix}/expenses`} element={<P fallback={<LedgerPageSkeleton label="Loading expenses" />}><ExpensesManagementPage /></P>} />
      <Route path={`${prefix}/accounting-report`} element={<P fallback={<AccountingReportSkeleton />}><AccountingReportPage /></P>} />
      <Route path={`${prefix}/library`} element={<P fallback={<LibraryPageSkeleton />}><LibraryPage /></P>} />
      <Route path={`${prefix}/transport`} element={<P fallback={<TransportPageSkeleton />}><TransportPage /></P>} />
      <Route path={`${prefix}/hostel`} element={<P fallback={<HostelPageSkeleton />}><HostelPage /></P>} />
      <Route path={`${prefix}/others-income`} element={<P fallback={<LedgerPageSkeleton label="Loading others income" />}><OthersIncomePage /></P>} />
      <Route path={`${prefix}/messages`} element={<P fallback={<MessagesPageSkeleton />}><MessagesPage /></P>} />
      <Route path={`${prefix}/notice`} element={<P fallback={<NoticeBoardPageSkeleton />}><NoticeBoardPage /></P>} />
      <Route path={`${prefix}/notifications`} element={<P fallback={<NotificationsPageSkeleton />}><NotificationsPage /></P>} />
      <Route path={`${prefix}/parent-portal`} element={<P fallback={<PortalPageSkeleton label="Loading parent portal" />}><ParentPortalPage /></P>} />
      <Route path={`${prefix}/student-portal`} element={<P fallback={<PortalPageSkeleton label="Loading student portal" />}><StudentPortalPage /></P>} />
      <Route path={`${prefix}/analytics`} element={<P fallback={<AnalyticsPageSkeleton />}><AnalyticsPage /></P>} />
      <Route path={`${prefix}/reports`} element={<P fallback={<ReportsPageSkeleton />}><ReportsPage /></P>} />
      <Route path={`${prefix}/settings`} element={<P fallback={<SettingsPageSkeleton />}><SettingsPage /></P>} />
    </>
  )
}

function AppContent() {
  const { isSubdomain, institution, resolved } = useSubdomain()

  if (isSubdomain && institution && resolved) {
    if (resolved.mode === 'subdomain' || resolved.mode === 'custom-domain') {
      return (
        <Suspense fallback={null}>
          <InstitutionLanding />
        </Suspense>
      )
    }
  }

  return (
    <AuthProvider>
      <UpdateToast />
      <RouteLoadingTracker />
      <Routes>
        <Route path="/i/:slug" element={<F><InstitutionLanding /></F>} />
        <Route path="/i/:slug/login" element={<F><InstitutionLoginRoute /></F>} />

        <Route element={<ProtectedRoute />}>
          <Route element={<F><AppLayout /></F>}>
            {renderModuleRoutes('/i/:slug/:role')}
          </Route>
        </Route>

        <Route element={<AuthRoute />}>
          {/* Super-admin login served on configured .env path and active secret */}
          {LOGIN_PATH && (
            <>
              <Route path={LOGIN_PATH} element={<F><LoginPage /></F>} />
              <Route path={LOGIN_ROUTE} element={<F><LoginPage /></F>} />
            </>
          )}
          <Route path="/:loginSecret" element={<F><LoginPage /></F>} />
          <Route path="/:loginSecret/login" element={<F><LoginPage /></F>} />
          <Route path="/super-admin/login" element={<Navigate to="/register" replace />} />
          <Route path="/superadmin/login" element={<Navigate to="/register" replace />} />
          <Route path="/superadmin" element={<Navigate to="/register" replace />} />
          <Route path="/superadmin/*" element={<Navigate to="/register" replace />} />
          <Route path="/login" element={<Navigate to="/register" replace />} />
          <Route path="/admin/login" element={<Navigate to="/register" replace />} />
          <Route path="/register" element={<F><InstitutionRegister /></F>} />
          <Route path="/" element={<Navigate to="/register" replace />} />
          <Route path="/dashboard" element={<DashboardRoute />} />
        </Route>

        <Route element={<RoleProtectedRoute allowedRoles={['super_admin']} />}>
          <Route element={<F><AppLayout /></F>}>
            <Route path="/super-admin" element={<P fallback={<SuperAdminPageSkeleton />}><SuperAdminPage /></P>} />
            <Route path="/super-admin/:subpage" element={<P fallback={<SuperAdminPageSkeleton />}><SuperAdminPage /></P>} />
          </Route>
        </Route>

        <Route element={<RoleProtectedRoute allowedRoles={['super_admin']} />}>
          <Route element={<F><AppLayout /></F>}>
            {renderModuleRoutes('/super-admin/admin')}
            <Route path="/super-admin/admin/payments" element={<P fallback={<TablePageSkeleton label="Loading payments" columns={6} rows={7} actions={1} filters={2} />}><SuperAdminPaymentsPage isBn={false} /></P>} />
            <Route path="/super-admin/admin/accounts" element={<P fallback={<TablePageSkeleton label="Loading accounts" columns={6} rows={7} actions={1} filters={2} />}><SuperAdminAccountsPage isBn={false} /></P>} />
          </Route>
        </Route>

        <Route element={<ViewingRoute />}>
          <Route element={<F><AppLayout /></F>}>
            {renderModuleRoutes('/super-admin/viewing/:role')}
            <Route path="/super-admin/viewing/:role/accounts" element={<P fallback={<TablePageSkeleton label="Loading accounts" columns={6} rows={7} actions={1} filters={2} />}><SuperAdminAccountsPage isBn={false} /></P>} />
          </Route>
        </Route>

        <Route path="*" element={<F><UnknownRoute /></F>} />
      </Routes>
    </AuthProvider>
  )
}

export default function App() {
  return <AppContent />
}
