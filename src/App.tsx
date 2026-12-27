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
import { Skeleton, SkeletonTable } from '@/components/ui/Skeleton'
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

function PageLoadingFallback() {
  return (
    <div className="space-y-4 py-2" role="status" aria-label="Loading page">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2 flex-1">
          <Skeleton variant="title" width="14rem" height="1.5rem" />
          <Skeleton variant="text" width="22rem" height="0.875rem" />
        </div>
        <Skeleton variant="rect" width="7.5rem" height="2.25rem" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Skeleton variant="rect" height="5.5rem" />
        <Skeleton variant="rect" height="5.5rem" />
        <Skeleton variant="rect" height="5.5rem" />
        <Skeleton variant="rect" height="5.5rem" />
      </div>
      <SkeletonTable rows={6} columns={5} />
    </div>
  )
}

/**
 * Inline boundary for routes rendered inside AppLayout's <Outlet /> so lazy-chunk
 * loading renders inside the content area and never blanks the Sidebar/Topbar.
 */
function P({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation()
  return (
    <ErrorBoundary resetKey={pathname}>
      <Suspense fallback={<PageLoadingFallback />}>{children}</Suspense>
    </ErrorBoundary>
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
            <Route path="/i/:slug/:role/dashboard" element={<P><DashboardPage /></P>} />
            <Route path="/i/:slug/:role/students" element={<P><StudentsPage /></P>} />
            <Route path="/i/:slug/:role/students/admission" element={<P><StudentAdmission /></P>} />
            <Route path="/i/:slug/:role/students/all" element={<P><AllStudentsPage /></P>} />
            <Route path="/i/:slug/:role/students/update" element={<P><UpdateStudentPage /></P>} />
            <Route path="/i/:slug/:role/students/bulk-update" element={<P><BulkUpdatePage /></P>} />
            <Route path="/i/:slug/:role/students/id-cards" element={<P><IDCardsPage /></P>} />
            <Route path="/i/:slug/:role/students/promotion" element={<P><PromotionPage /></P>} />
            <Route path="/i/:slug/:role/teachers" element={<P><TeachersPage /></P>} />
            <Route path="/i/:slug/:role/teachers/add" element={<P><AddTeacherPage /></P>} />
            <Route path="/i/:slug/:role/teachers/all" element={<P><AllTeachersPage /></P>} />
            <Route path="/i/:slug/:role/teachers/all/:id" element={<P><TeacherDetailPage /></P>} />
            <Route path="/i/:slug/:role/teachers/edit/:id" element={<P><EditTeacherPage /></P>} />
            <Route path="/i/:slug/:role/teachers/bulk-update" element={<P><TeacherBulkUpdatePage /></P>} />
            <Route path="/i/:slug/:role/teachers/departments" element={<P><DepartmentsPage /></P>} />
            <Route path="/i/:slug/:role/teachers/subjects" element={<P><SubjectsPage /></P>} />
            <Route path="/i/:slug/:role/teachers/designations" element={<P><DesignationsPage /></P>} />
            <Route path="/i/:slug/:role/classes" element={<P><ClassesPage /></P>} />
            <Route path="/i/:slug/:role/hr" element={<P><HRPage /></P>} />
            <Route path="/i/:slug/:role/attendance" element={<P><AttendancePage /></P>} />
            <Route path="/i/:slug/:role/exams" element={<P><ExamDashboard /></P>} />
            <Route path="/i/:slug/:role/exams/planning" element={<P><Step1Planning /></P>} />
            <Route path="/i/:slug/:role/exams/scheduling" element={<P><Step2Schedule /></P>} />
            <Route path="/i/:slug/:role/exams/evaluation" element={<P><Step3Evaluation /></P>} />
            <Route path="/i/:slug/:role/exams/results" element={<P><Step4Results /></P>} />
            <Route path="/i/:slug/:role/exams/marksheet" element={<P><Step5Marksheet /></P>} />
            <Route path="/i/:slug/:role/exams/omr" element={<P><OMRSheetPage /></P>} />
            <Route path="/i/:slug/:role/syllabus" element={<P><SyllabusPage /></P>} />
            <Route path="/i/:slug/:role/assignments" element={<P><AssignmentsPage /></P>} />
            <Route path="/i/:slug/:role/online" element={<P><OnlineClassesPage /></P>} />
            <Route path="/i/:slug/:role/finance" element={<P><FinancePage /></P>} />
            <Route path="/i/:slug/:role/payroll" element={<P><PayrollPage /></P>} />
            <Route path="/i/:slug/:role/store" element={<P><StorePage /></P>} />
            <Route path="/i/:slug/:role/expenses" element={<P><ExpensesManagementPage /></P>} />
            <Route path="/i/:slug/:role/accounting-report" element={<P><AccountingReportPage /></P>} />
            <Route path="/i/:slug/:role/library" element={<P><LibraryPage /></P>} />
            <Route path="/i/:slug/:role/transport" element={<P><TransportPage /></P>} />
            <Route path="/i/:slug/:role/hostel" element={<P><HostelPage /></P>} />
            <Route path="/i/:slug/:role/others-income" element={<P><OthersIncomePage /></P>} />
            <Route path="/i/:slug/:role/messages" element={<P><MessagesPage /></P>} />
            <Route path="/i/:slug/:role/notice" element={<P><NoticeBoardPage /></P>} />
            <Route path="/i/:slug/:role/notifications" element={<P><NotificationsPage /></P>} />
            <Route path="/i/:slug/:role/parent-portal" element={<P><ParentPortalPage /></P>} />
            <Route path="/i/:slug/:role/student-portal" element={<P><StudentPortalPage /></P>} />
            <Route path="/i/:slug/:role/analytics" element={<P><AnalyticsPage /></P>} />
            <Route path="/i/:slug/:role/reports" element={<P><ReportsPage /></P>} />
            <Route path="/i/:slug/:role/settings" element={<P><SettingsPage /></P>} />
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
            <Route path="/super-admin" element={<P><SuperAdminPage /></P>} />
            <Route path="/super-admin/:subpage" element={<P><SuperAdminPage /></P>} />
          </Route>
        </Route>

        <Route element={<RoleProtectedRoute allowedRoles={['super_admin']} />}>
          <Route element={<F><AppLayout /></F>}>
            <Route path="/super-admin/admin/dashboard" element={<P><DashboardPage /></P>} />
            <Route path="/super-admin/admin/students" element={<P><StudentsPage /></P>} />
            <Route path="/super-admin/admin/students/admission" element={<P><StudentAdmission /></P>} />
            <Route path="/super-admin/admin/students/all" element={<P><AllStudentsPage /></P>} />
            <Route path="/super-admin/admin/students/update" element={<P><UpdateStudentPage /></P>} />
            <Route path="/super-admin/admin/students/bulk-update" element={<P><BulkUpdatePage /></P>} />
            <Route path="/super-admin/admin/students/id-cards" element={<P><IDCardsPage /></P>} />
            <Route path="/super-admin/admin/students/promotion" element={<P><PromotionPage /></P>} />
            <Route path="/super-admin/admin/teachers" element={<P><TeachersPage /></P>} />
            <Route path="/super-admin/admin/teachers/add" element={<P><AddTeacherPage /></P>} />
            <Route path="/super-admin/admin/teachers/all" element={<P><AllTeachersPage /></P>} />
            <Route path="/super-admin/admin/teachers/all/:id" element={<P><TeacherDetailPage /></P>} />
            <Route path="/super-admin/admin/teachers/edit/:id" element={<P><EditTeacherPage /></P>} />
            <Route path="/super-admin/admin/teachers/bulk-update" element={<P><TeacherBulkUpdatePage /></P>} />
            <Route path="/super-admin/admin/teachers/departments" element={<P><DepartmentsPage /></P>} />
            <Route path="/super-admin/admin/teachers/subjects" element={<P><SubjectsPage /></P>} />
            <Route path="/super-admin/admin/teachers/designations" element={<P><DesignationsPage /></P>} />
            <Route path="/super-admin/admin/classes" element={<P><ClassesPage /></P>} />
            <Route path="/super-admin/admin/hr" element={<P><HRPage /></P>} />
            <Route path="/super-admin/admin/attendance" element={<P><AttendancePage /></P>} />
            <Route path="/super-admin/admin/exams" element={<P><ExamDashboard /></P>} />
            <Route path="/super-admin/admin/exams/planning" element={<P><Step1Planning /></P>} />
            <Route path="/super-admin/admin/exams/scheduling" element={<P><Step2Schedule /></P>} />
            <Route path="/super-admin/admin/exams/evaluation" element={<P><Step3Evaluation /></P>} />
            <Route path="/super-admin/admin/exams/results" element={<P><Step4Results /></P>} />
            <Route path="/super-admin/admin/exams/marksheet" element={<P><Step5Marksheet /></P>} />
            <Route path="/super-admin/admin/exams/omr" element={<P><OMRSheetPage /></P>} />
            <Route path="/super-admin/admin/syllabus" element={<P><SyllabusPage /></P>} />
            <Route path="/super-admin/admin/assignments" element={<P><AssignmentsPage /></P>} />
            <Route path="/super-admin/admin/online" element={<P><OnlineClassesPage /></P>} />
            <Route path="/super-admin/admin/finance" element={<P><FinancePage /></P>} />
            <Route path="/super-admin/admin/payroll" element={<P><PayrollPage /></P>} />
            <Route path="/super-admin/admin/store" element={<P><StorePage /></P>} />
            <Route path="/super-admin/admin/expenses" element={<P><ExpensesManagementPage /></P>} />
            <Route path="/super-admin/admin/accounting-report" element={<P><AccountingReportPage /></P>} />
            <Route path="/super-admin/admin/library" element={<P><LibraryPage /></P>} />
            <Route path="/super-admin/admin/transport" element={<P><TransportPage /></P>} />
            <Route path="/super-admin/admin/hostel" element={<P><HostelPage /></P>} />
            <Route path="/super-admin/admin/others-income" element={<P><OthersIncomePage /></P>} />
            <Route path="/super-admin/admin/messages" element={<P><MessagesPage /></P>} />
            <Route path="/super-admin/admin/notice" element={<P><NoticeBoardPage /></P>} />
            <Route path="/super-admin/admin/notifications" element={<P><NotificationsPage /></P>} />
            <Route path="/super-admin/admin/payments" element={<P><SuperAdminPaymentsPage isBn={false} /></P>} />
            <Route path="/super-admin/admin/parent-portal" element={<P><ParentPortalPage /></P>} />
            <Route path="/super-admin/admin/student-portal" element={<P><StudentPortalPage /></P>} />
            <Route path="/super-admin/admin/accounts" element={<P><SuperAdminAccountsPage isBn={false} /></P>} />
            <Route path="/super-admin/admin/analytics" element={<P><AnalyticsPage /></P>} />
            <Route path="/super-admin/admin/reports" element={<P><ReportsPage /></P>} />
            <Route path="/super-admin/admin/settings" element={<P><SettingsPage /></P>} />
          </Route>
        </Route>

        <Route element={<ViewingRoute />}>
          <Route element={<F><AppLayout /></F>}>
            <Route path="/super-admin/viewing/:role/dashboard" element={<P><DashboardPage /></P>} />
            <Route path="/super-admin/viewing/:role/students" element={<P><StudentsPage /></P>} />
            <Route path="/super-admin/viewing/:role/students/admission" element={<P><StudentAdmission /></P>} />
            <Route path="/super-admin/viewing/:role/students/all" element={<P><AllStudentsPage /></P>} />
            <Route path="/super-admin/viewing/:role/students/update" element={<P><UpdateStudentPage /></P>} />
            <Route path="/super-admin/viewing/:role/students/bulk-update" element={<P><BulkUpdatePage /></P>} />
            <Route path="/super-admin/viewing/:role/students/id-cards" element={<P><IDCardsPage /></P>} />
            <Route path="/super-admin/viewing/:role/students/promotion" element={<P><PromotionPage /></P>} />
            <Route path="/super-admin/viewing/:role/teachers" element={<P><TeachersPage /></P>} />
            <Route path="/super-admin/viewing/:role/teachers/add" element={<P><AddTeacherPage /></P>} />
            <Route path="/super-admin/viewing/:role/teachers/all" element={<P><AllTeachersPage /></P>} />
            <Route path="/super-admin/viewing/:role/teachers/all/:id" element={<P><TeacherDetailPage /></P>} />
            <Route path="/super-admin/viewing/:role/teachers/edit/:id" element={<P><EditTeacherPage /></P>} />
            <Route path="/super-admin/viewing/:role/teachers/bulk-update" element={<P><TeacherBulkUpdatePage /></P>} />
            <Route path="/super-admin/viewing/:role/teachers/departments" element={<P><DepartmentsPage /></P>} />
            <Route path="/super-admin/viewing/:role/teachers/subjects" element={<P><SubjectsPage /></P>} />
            <Route path="/super-admin/viewing/:role/teachers/designations" element={<P><DesignationsPage /></P>} />
            <Route path="/super-admin/viewing/:role/classes" element={<P><ClassesPage /></P>} />
            <Route path="/super-admin/viewing/:role/hr" element={<P><HRPage /></P>} />
            <Route path="/super-admin/viewing/:role/attendance" element={<P><AttendancePage /></P>} />
            <Route path="/super-admin/viewing/:role/exams" element={<P><ExamDashboard /></P>} />
            <Route path="/super-admin/viewing/:role/exams/planning" element={<P><Step1Planning /></P>} />
            <Route path="/super-admin/viewing/:role/exams/scheduling" element={<P><Step2Schedule /></P>} />
            <Route path="/super-admin/viewing/:role/exams/evaluation" element={<P><Step3Evaluation /></P>} />
            <Route path="/super-admin/viewing/:role/exams/results" element={<P><Step4Results /></P>} />
            <Route path="/super-admin/viewing/:role/exams/marksheet" element={<P><Step5Marksheet /></P>} />
            <Route path="/super-admin/viewing/:role/exams/omr" element={<P><OMRSheetPage /></P>} />
            <Route path="/super-admin/viewing/:role/syllabus" element={<P><SyllabusPage /></P>} />
            <Route path="/super-admin/viewing/:role/assignments" element={<P><AssignmentsPage /></P>} />
            <Route path="/super-admin/viewing/:role/online" element={<P><OnlineClassesPage /></P>} />
            <Route path="/super-admin/viewing/:role/finance" element={<P><FinancePage /></P>} />
            <Route path="/super-admin/viewing/:role/payroll" element={<P><PayrollPage /></P>} />
            <Route path="/super-admin/viewing/:role/store" element={<P><StorePage /></P>} />
            <Route path="/super-admin/viewing/:role/expenses" element={<P><ExpensesManagementPage /></P>} />
            <Route path="/super-admin/viewing/:role/accounting-report" element={<P><AccountingReportPage /></P>} />
            <Route path="/super-admin/viewing/:role/library" element={<P><LibraryPage /></P>} />
            <Route path="/super-admin/viewing/:role/transport" element={<P><TransportPage /></P>} />
            <Route path="/super-admin/viewing/:role/hostel" element={<P><HostelPage /></P>} />
            <Route path="/super-admin/viewing/:role/others-income" element={<P><OthersIncomePage /></P>} />
            <Route path="/super-admin/viewing/:role/messages" element={<P><MessagesPage /></P>} />
            <Route path="/super-admin/viewing/:role/notice" element={<P><NoticeBoardPage /></P>} />
            <Route path="/super-admin/viewing/:role/notifications" element={<P><NotificationsPage /></P>} />
            <Route path="/super-admin/viewing/:role/parent-portal" element={<P><ParentPortalPage /></P>} />
            <Route path="/super-admin/viewing/:role/student-portal" element={<P><StudentPortalPage /></P>} />
            <Route path="/super-admin/viewing/:role/accounts" element={<P><SuperAdminAccountsPage isBn={false} /></P>} />
            <Route path="/super-admin/viewing/:role/analytics" element={<P><AnalyticsPage /></P>} />
            <Route path="/super-admin/viewing/:role/reports" element={<P><ReportsPage /></P>} />
            <Route path="/super-admin/viewing/:role/settings" element={<P><SettingsPage /></P>} />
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
