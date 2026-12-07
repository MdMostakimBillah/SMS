import { Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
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
            <Route path="/i/:slug/:role/dashboard" element={<F><DashboardPage /></F>} />
            <Route path="/i/:slug/:role/students" element={<F><StudentsPage /></F>} />
            <Route path="/i/:slug/:role/students/admission" element={<F><StudentAdmission /></F>} />
            <Route path="/i/:slug/:role/students/all" element={<F><AllStudentsPage /></F>} />
            <Route path="/i/:slug/:role/students/update" element={<F><UpdateStudentPage /></F>} />
            <Route path="/i/:slug/:role/students/bulk-update" element={<F><BulkUpdatePage /></F>} />
            <Route path="/i/:slug/:role/students/id-cards" element={<F><IDCardsPage /></F>} />
            <Route path="/i/:slug/:role/students/promotion" element={<F><PromotionPage /></F>} />
            <Route path="/i/:slug/:role/teachers" element={<F><TeachersPage /></F>} />
            <Route path="/i/:slug/:role/teachers/add" element={<F><AddTeacherPage /></F>} />
            <Route path="/i/:slug/:role/teachers/all" element={<F><AllTeachersPage /></F>} />
            <Route path="/i/:slug/:role/teachers/all/:id" element={<F><TeacherDetailPage /></F>} />
            <Route path="/i/:slug/:role/teachers/edit/:id" element={<F><EditTeacherPage /></F>} />
            <Route path="/i/:slug/:role/teachers/bulk-update" element={<F><TeacherBulkUpdatePage /></F>} />
            <Route path="/i/:slug/:role/teachers/departments" element={<F><DepartmentsPage /></F>} />
            <Route path="/i/:slug/:role/teachers/subjects" element={<F><SubjectsPage /></F>} />
            <Route path="/i/:slug/:role/teachers/designations" element={<F><DesignationsPage /></F>} />
            <Route path="/i/:slug/:role/classes" element={<F><ClassesPage /></F>} />
            <Route path="/i/:slug/:role/hr" element={<F><HRPage /></F>} />
            <Route path="/i/:slug/:role/attendance" element={<F><AttendancePage /></F>} />
            <Route path="/i/:slug/:role/exams" element={<F><ExamDashboard /></F>} />
            <Route path="/i/:slug/:role/exams/planning" element={<F><Step1Planning /></F>} />
            <Route path="/i/:slug/:role/exams/scheduling" element={<F><Step2Schedule /></F>} />
            <Route path="/i/:slug/:role/exams/evaluation" element={<F><Step3Evaluation /></F>} />
            <Route path="/i/:slug/:role/exams/results" element={<F><Step4Results /></F>} />
            <Route path="/i/:slug/:role/exams/marksheet" element={<F><Step5Marksheet /></F>} />
            <Route path="/i/:slug/:role/exams/omr" element={<F><OMRSheetPage /></F>} />
            <Route path="/i/:slug/:role/syllabus" element={<F><SyllabusPage /></F>} />
            <Route path="/i/:slug/:role/assignments" element={<F><AssignmentsPage /></F>} />
            <Route path="/i/:slug/:role/online" element={<F><OnlineClassesPage /></F>} />
            <Route path="/i/:slug/:role/finance" element={<F><FinancePage /></F>} />
            <Route path="/i/:slug/:role/payroll" element={<F><PayrollPage /></F>} />
            <Route path="/i/:slug/:role/store" element={<F><StorePage /></F>} />
            <Route path="/i/:slug/:role/expenses" element={<F><ExpensesManagementPage /></F>} />
            <Route path="/i/:slug/:role/accounting-report" element={<F><AccountingReportPage /></F>} />
            <Route path="/i/:slug/:role/library" element={<F><LibraryPage /></F>} />
            <Route path="/i/:slug/:role/transport" element={<F><TransportPage /></F>} />
            <Route path="/i/:slug/:role/hostel" element={<F><HostelPage /></F>} />
            <Route path="/i/:slug/:role/others-income" element={<F><OthersIncomePage /></F>} />
            <Route path="/i/:slug/:role/messages" element={<F><MessagesPage /></F>} />
            <Route path="/i/:slug/:role/notice" element={<F><NoticeBoardPage /></F>} />
            <Route path="/i/:slug/:role/notifications" element={<F><NotificationsPage /></F>} />
            <Route path="/i/:slug/:role/parent-portal" element={<F><ParentPortalPage /></F>} />
            <Route path="/i/:slug/:role/student-portal" element={<F><StudentPortalPage /></F>} />
            <Route path="/i/:slug/:role/analytics" element={<F><AnalyticsPage /></F>} />
            <Route path="/i/:slug/:role/reports" element={<F><ReportsPage /></F>} />
            <Route path="/i/:slug/:role/settings" element={<F><SettingsPage /></F>} />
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
            <Route path="/super-admin" element={<F><SuperAdminPage /></F>} />
            <Route path="/super-admin/:subpage" element={<F><SuperAdminPage /></F>} />
          </Route>
        </Route>

        <Route element={<RoleProtectedRoute allowedRoles={['super_admin']} />}>
          <Route element={<F><AppLayout /></F>}>
            <Route path="/super-admin/admin/dashboard" element={<F><DashboardPage /></F>} />
            <Route path="/super-admin/admin/students" element={<F><StudentsPage /></F>} />
            <Route path="/super-admin/admin/students/admission" element={<F><StudentAdmission /></F>} />
            <Route path="/super-admin/admin/students/all" element={<F><AllStudentsPage /></F>} />
            <Route path="/super-admin/admin/students/update" element={<F><UpdateStudentPage /></F>} />
            <Route path="/super-admin/admin/students/bulk-update" element={<F><BulkUpdatePage /></F>} />
            <Route path="/super-admin/admin/students/id-cards" element={<F><IDCardsPage /></F>} />
            <Route path="/super-admin/admin/students/promotion" element={<F><PromotionPage /></F>} />
            <Route path="/super-admin/admin/teachers" element={<F><TeachersPage /></F>} />
            <Route path="/super-admin/admin/teachers/add" element={<F><AddTeacherPage /></F>} />
            <Route path="/super-admin/admin/teachers/all" element={<F><AllTeachersPage /></F>} />
            <Route path="/super-admin/admin/teachers/all/:id" element={<F><TeacherDetailPage /></F>} />
            <Route path="/super-admin/admin/teachers/edit/:id" element={<F><EditTeacherPage /></F>} />
            <Route path="/super-admin/admin/teachers/bulk-update" element={<F><TeacherBulkUpdatePage /></F>} />
            <Route path="/super-admin/admin/teachers/departments" element={<F><DepartmentsPage /></F>} />
            <Route path="/super-admin/admin/teachers/subjects" element={<F><SubjectsPage /></F>} />
            <Route path="/super-admin/admin/teachers/designations" element={<F><DesignationsPage /></F>} />
            <Route path="/super-admin/admin/classes" element={<F><ClassesPage /></F>} />
            <Route path="/super-admin/admin/hr" element={<F><HRPage /></F>} />
            <Route path="/super-admin/admin/attendance" element={<F><AttendancePage /></F>} />
            <Route path="/super-admin/admin/exams" element={<F><ExamDashboard /></F>} />
            <Route path="/super-admin/admin/exams/planning" element={<F><Step1Planning /></F>} />
            <Route path="/super-admin/admin/exams/scheduling" element={<F><Step2Schedule /></F>} />
            <Route path="/super-admin/admin/exams/evaluation" element={<F><Step3Evaluation /></F>} />
            <Route path="/super-admin/admin/exams/results" element={<F><Step4Results /></F>} />
            <Route path="/super-admin/admin/exams/marksheet" element={<F><Step5Marksheet /></F>} />
            <Route path="/super-admin/admin/exams/omr" element={<F><OMRSheetPage /></F>} />
            <Route path="/super-admin/admin/syllabus" element={<F><SyllabusPage /></F>} />
            <Route path="/super-admin/admin/assignments" element={<F><AssignmentsPage /></F>} />
            <Route path="/super-admin/admin/online" element={<F><OnlineClassesPage /></F>} />
            <Route path="/super-admin/admin/finance" element={<F><FinancePage /></F>} />
            <Route path="/super-admin/admin/payroll" element={<F><PayrollPage /></F>} />
            <Route path="/super-admin/admin/store" element={<F><StorePage /></F>} />
            <Route path="/super-admin/admin/expenses" element={<F><ExpensesManagementPage /></F>} />
            <Route path="/super-admin/admin/accounting-report" element={<F><AccountingReportPage /></F>} />
            <Route path="/super-admin/admin/library" element={<F><LibraryPage /></F>} />
            <Route path="/super-admin/admin/transport" element={<F><TransportPage /></F>} />
            <Route path="/super-admin/admin/hostel" element={<F><HostelPage /></F>} />
            <Route path="/super-admin/admin/others-income" element={<F><OthersIncomePage /></F>} />
            <Route path="/super-admin/admin/messages" element={<F><MessagesPage /></F>} />
            <Route path="/super-admin/admin/notice" element={<F><NoticeBoardPage /></F>} />
            <Route path="/super-admin/admin/notifications" element={<F><NotificationsPage /></F>} />
            <Route path="/super-admin/admin/payments" element={<F><SuperAdminPaymentsPage isBn={false} /></F>} />
            <Route path="/super-admin/admin/parent-portal" element={<F><ParentPortalPage /></F>} />
            <Route path="/super-admin/admin/student-portal" element={<F><StudentPortalPage /></F>} />
            <Route path="/super-admin/admin/accounts" element={<F><SuperAdminAccountsPage isBn={false} /></F>} />
            <Route path="/super-admin/admin/analytics" element={<F><AnalyticsPage /></F>} />
            <Route path="/super-admin/admin/reports" element={<F><ReportsPage /></F>} />
            <Route path="/super-admin/admin/settings" element={<F><SettingsPage /></F>} />
          </Route>
        </Route>

        <Route element={<ViewingRoute />}>
          <Route element={<F><AppLayout /></F>}>
            <Route path="/super-admin/viewing/:role/dashboard" element={<F><DashboardPage /></F>} />
            <Route path="/super-admin/viewing/:role/students" element={<F><StudentsPage /></F>} />
            <Route path="/super-admin/viewing/:role/students/admission" element={<F><StudentAdmission /></F>} />
            <Route path="/super-admin/viewing/:role/students/all" element={<F><AllStudentsPage /></F>} />
            <Route path="/super-admin/viewing/:role/students/update" element={<F><UpdateStudentPage /></F>} />
            <Route path="/super-admin/viewing/:role/students/bulk-update" element={<F><BulkUpdatePage /></F>} />
            <Route path="/super-admin/viewing/:role/students/id-cards" element={<F><IDCardsPage /></F>} />
            <Route path="/super-admin/viewing/:role/students/promotion" element={<F><PromotionPage /></F>} />
            <Route path="/super-admin/viewing/:role/teachers" element={<F><TeachersPage /></F>} />
            <Route path="/super-admin/viewing/:role/teachers/add" element={<F><AddTeacherPage /></F>} />
            <Route path="/super-admin/viewing/:role/teachers/all" element={<F><AllTeachersPage /></F>} />
            <Route path="/super-admin/viewing/:role/teachers/all/:id" element={<F><TeacherDetailPage /></F>} />
            <Route path="/super-admin/viewing/:role/teachers/edit/:id" element={<F><EditTeacherPage /></F>} />
            <Route path="/super-admin/viewing/:role/teachers/bulk-update" element={<F><TeacherBulkUpdatePage /></F>} />
            <Route path="/super-admin/viewing/:role/teachers/departments" element={<F><DepartmentsPage /></F>} />
            <Route path="/super-admin/viewing/:role/teachers/subjects" element={<F><SubjectsPage /></F>} />
            <Route path="/super-admin/viewing/:role/teachers/designations" element={<F><DesignationsPage /></F>} />
            <Route path="/super-admin/viewing/:role/classes" element={<F><ClassesPage /></F>} />
            <Route path="/super-admin/viewing/:role/hr" element={<F><HRPage /></F>} />
            <Route path="/super-admin/viewing/:role/attendance" element={<F><AttendancePage /></F>} />
            <Route path="/super-admin/viewing/:role/exams" element={<F><ExamDashboard /></F>} />
            <Route path="/super-admin/viewing/:role/exams/planning" element={<F><Step1Planning /></F>} />
            <Route path="/super-admin/viewing/:role/exams/scheduling" element={<F><Step2Schedule /></F>} />
            <Route path="/super-admin/viewing/:role/exams/evaluation" element={<F><Step3Evaluation /></F>} />
            <Route path="/super-admin/viewing/:role/exams/results" element={<F><Step4Results /></F>} />
            <Route path="/super-admin/viewing/:role/exams/marksheet" element={<F><Step5Marksheet /></F>} />
            <Route path="/super-admin/viewing/:role/exams/omr" element={<F><OMRSheetPage /></F>} />
            <Route path="/super-admin/viewing/:role/syllabus" element={<F><SyllabusPage /></F>} />
            <Route path="/super-admin/viewing/:role/assignments" element={<F><AssignmentsPage /></F>} />
            <Route path="/super-admin/viewing/:role/online" element={<F><OnlineClassesPage /></F>} />
            <Route path="/super-admin/viewing/:role/finance" element={<F><FinancePage /></F>} />
            <Route path="/super-admin/viewing/:role/payroll" element={<F><PayrollPage /></F>} />
            <Route path="/super-admin/viewing/:role/store" element={<F><StorePage /></F>} />
            <Route path="/super-admin/viewing/:role/expenses" element={<F><ExpensesManagementPage /></F>} />
            <Route path="/super-admin/viewing/:role/accounting-report" element={<F><AccountingReportPage /></F>} />
            <Route path="/super-admin/viewing/:role/library" element={<F><LibraryPage /></F>} />
            <Route path="/super-admin/viewing/:role/transport" element={<F><TransportPage /></F>} />
            <Route path="/super-admin/viewing/:role/hostel" element={<F><HostelPage /></F>} />
            <Route path="/super-admin/viewing/:role/others-income" element={<F><OthersIncomePage /></F>} />
            <Route path="/super-admin/viewing/:role/messages" element={<F><MessagesPage /></F>} />
            <Route path="/super-admin/viewing/:role/notice" element={<F><NoticeBoardPage /></F>} />
            <Route path="/super-admin/viewing/:role/notifications" element={<F><NotificationsPage /></F>} />
            <Route path="/super-admin/viewing/:role/parent-portal" element={<F><ParentPortalPage /></F>} />
            <Route path="/super-admin/viewing/:role/student-portal" element={<F><StudentPortalPage /></F>} />
            <Route path="/super-admin/viewing/:role/accounts" element={<F><SuperAdminAccountsPage isBn={false} /></F>} />
            <Route path="/super-admin/viewing/:role/analytics" element={<F><AnalyticsPage /></F>} />
            <Route path="/super-admin/viewing/:role/reports" element={<F><ReportsPage /></F>} />
            <Route path="/super-admin/viewing/:role/settings" element={<F><SettingsPage /></F>} />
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
