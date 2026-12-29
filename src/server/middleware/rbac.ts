import type { AppResponse, NextFunction } from '../webRouter'
import type { AuthenticatedRequest } from './auth'

const KNOWN_ROLES = new Set(['super_admin', 'school_admin', 'teacher', 'student', 'hr_admin'])

export function requireRole(...allowed: string[]) {
  const allowedSet = new Set(allowed)
  return (req: AuthenticatedRequest, res: AppResponse, next: NextFunction) => {
    const role = req.userRole
    if (!role || !KNOWN_ROLES.has(role) || !allowedSet.has(role)) {
      return res.status(403).json({ error: 'Forbidden' })
    }
    next()
  }
}

export function requireSchool(req: AuthenticatedRequest, res: AppResponse, next: NextFunction) {
  if (req.userRole === 'super_admin') {
    return next()
  }
  if (!req.schoolId) {
    return res.status(403).json({ error: 'No tenant context' })
  }
  next()
}

export type TenantReadScope = { ok: true; where: { schoolId?: string } } | { ok: false }

export function resolveTenantReadScope(req: AuthenticatedRequest, requested?: string): TenantReadScope {
  if (req.userRole === 'super_admin') {
    if (requested) {
      if (requested === 'all') return { ok: true, where: {} }
      return { ok: true, where: { schoolId: requested } }
    }
    if (req.schoolId) {
      return { ok: true, where: { schoolId: req.schoolId } }
    }
    return { ok: true, where: {} }
  }
  if (!req.schoolId) return { ok: false }
  return { ok: true, where: { schoolId: req.schoolId } }
}
