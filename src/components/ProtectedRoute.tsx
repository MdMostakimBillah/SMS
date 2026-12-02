import { Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { useSuperAdminStore } from '@/store/superAdminStore'
import { usePermission } from '@/hooks/usePermission'
import { useServerDataSync } from '@/hooks/useServerDataSync'
import { INSTITUTION_ROLES, type InstitutionRole } from '@/lib/navUtils'
import { BrandLoadingScreen } from '@/components/ui/BrandLoadingScreen'
import { ConnectionErrorScreen } from '@/components/ui/ConnectionErrorScreen'

const ROUTE_TO_PERMISSION: Record<string, string> = {
  dashboard: 'dashboard',
  classes: 'classes',
  teachers: 'teachers',
  students: 'students',
  hr: 'hr',
  attendance: 'attendance',
  exams: 'exams',
  syllabus: 'syllabus',
  assignments: 'assignments',
  online: 'online',
  finance: 'finance',
  payroll: 'payroll',
  store: 'store',
  expenses: 'finance.expenses',
  'accounting-report': 'accounting',
  'others-income': 'finance.others_income',
  library: 'library',
  transport: 'transport',
  hostel: 'hostel',
  messages: 'messages',
  notice: 'notice',
  notifications: 'notifications',
  analytics: 'analytics',
  reports: 'reports',
  settings: 'settings',
}

export function getLoginRedirect(slug?: string): string {
  const s = slug || sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug')
  if (s) return `/i/${s}`
  return '/register'
}

export function getInstitutionHome(user: { role: string; subdomain?: string | null; schoolDomain?: string | null } | null, fallbackSlug?: string): string {
  if (!user) return getLoginRedirect(fallbackSlug)
  if (user.role === 'super_admin') return '/super-admin/admin/dashboard'
  const slug =
    fallbackSlug ||
    sessionStorage.getItem('edutech_inst_slug') ||
    localStorage.getItem('edutech_inst_slug') ||
    user.subdomain ||
    (user as any).schoolDomain ||
    (user as any).school?.domain
  const role = (user.role === 'school_admin' || user.role === 'super_admin') ? 'admin' : user.role
  if (slug) return `/i/${slug}/${role}/dashboard`
  return '/register'
}

export function ProtectedRoute() {
  const { user, loading, restoreFailed, retryRestore } = useAuth()
  const { role, slug } = useParams<{ role: string; slug: string }>()
  const location = useLocation()
  const navigate = useNavigate()
  const { canRead, isAdmin } = usePermission()
  const viewingInstitutionId = useSuperAdminStore((s) => s.viewingInstitutionId)

  // Server-authoritative teacher/department data (Phase 7) — starts once per
  // verified server session; the store dedupes and rate-limits the fetches.
  useServerDataSync(!loading && !!user)

  if (loading) return <BrandLoadingScreen />
  if (!user) {
    // Server unreachable ≠ not signed in: offer a retry instead of implying
    // the session ended (and never trust cached localStorage identity).
    if (restoreFailed) {
      return (
        <ConnectionErrorScreen
          onRetry={retryRestore}
          onSignIn={() => navigate(getLoginRedirect(slug), { replace: true })}
        />
      )
    }
    return <Navigate to={getLoginRedirect(slug)} replace />
  }

  const isViewing = user.role === 'super_admin' && (!!viewingInstitutionId || !!sessionStorage.getItem('edutech_viewing_id'))

  if (role && INSTITUTION_ROLES.includes(role as InstitutionRole)) {
    if (isViewing) {
      const allowedViewingRoles = ['admin', 'teacher', 'student', 'supervisor', 'manager', 'staff', 'guardian']
      if (!allowedViewingRoles.includes(role)) {
        return <Navigate to="/super-admin/viewing/admin/dashboard" replace />
      }
    } else {
      const userRole = (user.role === 'super_admin' || user.role === 'school_admin') ? 'admin' : user.role
      if (role !== userRole) {
        if (user.role === 'super_admin') return <Navigate to="/super-admin/admin/dashboard" replace />
        return <Navigate to={getInstitutionHome(user, slug)} replace />
      }

      // Permission check for institution pages (skip for super_admin viewing)
      // Dashboard and Settings are always accessible — dashboard renders the employee's own
      // dashboard/authorized sections, and settings allows personal password/theme management.
      if (!isAdmin && user.role !== 'super_admin') {
        const pathParts = location.pathname.split('/')
        // URL structure: /i/{slug}/{role}/{page}/...
        const pageSegment = pathParts[4] || ''
        if (pageSegment === 'parent-portal') {
          if (user.role !== 'parent' && user.role !== 'guardian' && !canRead('students')) {
            return <Navigate to={getInstitutionHome(user, slug)} replace />
          }
        } else if (pageSegment === 'student-portal') {
          if (user.role !== 'student' && !canRead('students')) {
            return <Navigate to={getInstitutionHome(user, slug)} replace />
          }
        } else {
          const permKey = ROUTE_TO_PERMISSION[pageSegment]
          if (permKey && permKey !== 'dashboard' && permKey !== 'settings' && !canRead(permKey)) {
            return <Navigate to={getInstitutionHome(user, slug)} replace />
          }
        }
      }
    }
  }

  return <Outlet />
}

export function ViewingRoute() {
  const { user, loading, restoreFailed, retryRestore } = useAuth()
  const navigate = useNavigate()
  const viewingInstitutionId = useSuperAdminStore((s) => s.viewingInstitutionId)

  if (loading) return <BrandLoadingScreen />
  if (!user) {
    if (restoreFailed) {
      return <ConnectionErrorScreen onRetry={retryRestore} onSignIn={() => navigate('/register', { replace: true })} />
    }
    return <Navigate to="/register" replace />
  }
  if (user.role !== 'super_admin') return <Navigate to={getInstitutionHome(user)} replace />
  if (!viewingInstitutionId && !sessionStorage.getItem('edutech_viewing_id')) return <Navigate to="/super-admin/schools" replace />

  return <Outlet />
}

export function RoleProtectedRoute({ allowedRoles }: { allowedRoles: string[] }) {
  const { user, loading, restoreFailed, retryRestore } = useAuth()
  const navigate = useNavigate()

  if (loading) return <BrandLoadingScreen />
  if (!user) {
    if (restoreFailed) {
      return <ConnectionErrorScreen onRetry={retryRestore} onSignIn={() => navigate('/register', { replace: true })} />
    }
    return <Navigate to="/register" replace />
  }
  if (!allowedRoles.includes(user.role)) {
    if (user.role === 'super_admin') return <Navigate to="/super-admin/admin/dashboard" replace />
    return <Navigate to={getInstitutionHome(user)} replace />
  }

  return <Outlet />
}
