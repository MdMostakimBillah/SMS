import type { AppRequest, AppResponse, NextFunction } from '../webRouter'
import { timingSafeEqual } from 'node:crypto'
import { SESSION_COOKIE, CSRF_COOKIE, CSRF_HEADER } from './auth'

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

export function csrfProtection(req: AppRequest, res: AppResponse, next: NextFunction) {
  const method = req.method.toUpperCase()
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next()
  }

  if (req.path === '/auth/verify-login-path' || req.originalUrl.split('?')[0] === '/api/auth/verify-login-path') {
    return next()
  }

  const sessionCookie = req.cookies?.[SESSION_COOKIE]
  if (!sessionCookie) {
    return next()
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE]
  const headerToken = req.headers[CSRF_HEADER]

  if (!cookieToken || !headerToken || !safeEqual(cookieToken, headerToken)) {
    return res.status(403).json({ error: 'Invalid or missing CSRF token' })
  }
  next()
}
