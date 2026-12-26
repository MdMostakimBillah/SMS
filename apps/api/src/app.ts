import express, { type Express, type Request, type Response, type NextFunction } from 'express'
import crypto from 'node:crypto'
import cors from 'cors'
import helmet from 'helmet'
import compression from 'compression'
import rateLimit from 'express-rate-limit'
import cookieParser from 'cookie-parser'
import type { PrismaClient } from '@prisma/client'
import { toNodeHandler } from 'better-auth/node'
import { auth } from './lib/better-auth.js'
import { authRouter } from './routes/auth.js'
import { teacherRouter } from './routes/teachers.js'
import { departmentRouter } from './routes/departments.js'
import { subjectRouter } from './routes/subjects.js'
import { designationRouter } from './routes/designations.js'
import { noticeRouter } from './routes/notices.js'
import { mediaRouter } from './routes/media.js'
import { schoolRouter } from './routes/schools.js'
import { studentRouter } from './routes/students.js'
import { backupRouter } from './routes/backup.js'
import { licenseRouter } from './routes/license.js'
import { classRouter } from './routes/classes.js'
import { feesRouter } from './routes/fees.js'
import { storeRouter } from './routes/store.js'
import { transportRouter } from './routes/transport.js'
import { hostelRouter } from './routes/hostel.js'
import { othersIncomeRouter } from './routes/othersIncome.js'
import { expensesRouter } from './routes/expenses.js'
import { hrRouter } from './routes/hr.js'
import { examsRouter } from './routes/exams.js'
import { syllabusRouter } from './routes/syllabus.js'
import { assignmentsRouter } from './routes/assignments.js'
import { onlineRouter } from './routes/online.js'
import { attendanceRouter } from './routes/attendance.js'
import { libraryRouter } from './routes/library.js'
import { notificationsRouter } from './routes/notifications.js'
import { institutionPaymentsRouter } from './routes/institutionPayments.js'
import { smsRouter } from './routes/sms.js'
import { storageRequestsRouter } from './routes/storageRequests.js'
import { csrfProtection } from './middleware/csrf.js'
import { LAN_OR_LOCAL_ORIGIN_RE, requireTrustedOrigin } from './middleware/origin.js'
import { SCHOOL_AUTH_SELECT } from './lib/resolveSchool.js'
import type { MediaStorage } from './storage.js'
import type { DbKeepAlive } from './lib/db-keepalive.js'
import { getSmtpStatus, verifySmtpConnection } from './lib/mailer.js'

export interface AppOptions {
  prisma: PrismaClient
  jwtSecret: string
  corsOrigin: string
  /** R2-backed media storage; null (media routes answer 503) when unconfigured. */
  storage?: MediaStorage | null
  /** Secret used to verify signed license keys; empty string disables licensing. */
  licenseSecret?: string
  /** Database keep-alive monitor to track active query traffic. */
  dbKeepAlive?: DbKeepAlive
  /** Disable Express compression when mounted behind Next.js / Vercel edge compression. */
  enableCompression?: boolean
}

export function createApp({
  prisma,
  jwtSecret,
  corsOrigin,
  storage = null,
  licenseSecret = '',
  dbKeepAlive,
  enableCompression = true,
}: AppOptions): Express {
  const app = express()

  const allowedOrigins = corsOrigin.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
  // Private/LAN origins are NOT trusted automatically: every deployment serves
  // the frontend and /api from one origin via nginx, so credentialed CORS is
  // only needed for local development (CORS_ORIGIN) — or, for LAN development
  // against a directly-exposed API, the explicit ALLOW_PRIVATE_ORIGINS=true
  // opt-in below (see .env.example).
  const allowPrivateOrigins = process.env.ALLOW_PRIVATE_ORIGINS === 'true'
  const corsDelegate = (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
    if (!origin) return callback(null, true)
    const o = origin.toLowerCase()
    if (allowedOrigins.includes(o) || (allowPrivateOrigins && LAN_OR_LOCAL_ORIGIN_RE.test(o))) {
      return callback(null, true)
    }
    callback(null, false)
  }

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  )
  if (enableCompression) {
    app.use(compression())
  }
  app.use(cors({ origin: corsDelegate, credentials: true }))
  app.use('/api/storage-requests', express.json({ limit: '50mb' }))
  app.use(express.json({ limit: '10mb' }))
  app.use(cookieParser())

  app.set('trust proxy', 1)
  app.use(
    rateLimit({
      windowMs: 60 * 1000,
      limit: Number(process.env.RATE_LIMIT_GLOBAL_PER_MIN || 6000),
      keyGenerator: (req) => {
        const cookies = (req as Request & { cookies?: Record<string, string> }).cookies
        const sid =
          cookies?.edutech_sid ||
          cookies?.['__Secure-better-auth.session_token'] ||
          cookies?.['better-auth.session_token']
        if (sid) {
          return `sess:${crypto.createHash('sha256').update(sid).digest('hex').slice(0, 16)}`
        }
        return `ip:${req.ip || 'unknown'}`
      },
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many requests, please try again later' },
    })
  )

  // Track database and API activity to debounce keepalive queries during active usage
  if (dbKeepAlive) {
    app.use(dbKeepAlive.createActivityMiddleware())
  }

  // Cookie-session CSRF protection for every mutating /api request
  app.use('/api', csrfProtection)

  app.get('/health', async (req: Request, res: Response) => {
    if (req.query.check === 'db') {
      try {
        const start = performance.now()
        await prisma.$queryRawUnsafe('SELECT 1')
        const latencyMs = Math.round((performance.now() - start) * 100) / 100
        dbKeepAlive?.recordActivity()
        return res.json({
          status: 'ok',
          database: 'connected',
          latencyMs,
          timestamp: new Date().toISOString(),
        })
      } catch {
        return res.status(503).json({
          status: 'degraded',
          database: 'disconnected',
          error: 'Database ping failed',
          timestamp: new Date().toISOString(),
        })
      }
    }
    if (req.query.check === 'office_hours') {
      const withinWindow = dbKeepAlive?.isWithinActiveWindow() ?? false
      if (!withinWindow || !dbKeepAlive) {
        return res.json({
          status: 'ok',
          mode: dbKeepAlive?.getMode() ?? 'off',
          activeWindow: false,
          database: 'default_auto_suspend',
          timestamp: new Date().toISOString(),
        })
      }
      const result = await dbKeepAlive.ping()
      return res.status(result.ok ? 200 : 503).json({
        status: result.ok ? 'ok' : 'degraded',
        mode: dbKeepAlive.getMode(),
        activeWindow: true,
        database: result.ok ? 'connected' : 'disconnected',
        latencyMs: result.latencyMs,
        ...(result.error ? { error: 'Database ping failed' } : {}),
        timestamp: new Date().toISOString(),
      })
    }
    if (req.query.check === 'smtp') {
      const smtpStatus = getSmtpStatus()
      const verifyRes = await verifySmtpConnection()
      return res.status(verifyRes.ok ? 200 : 503).json({
        status: verifyRes.ok ? 'ok' : 'degraded',
        smtp: {
          ...smtpStatus,
          ok: verifyRes.ok,
          ...(verifyRes.portUsed ? { portUsed: verifyRes.portUsed } : {}),
          ...(verifyRes.error ? { error: verifyRes.error } : {}),
        },
        timestamp: new Date().toISOString(),
      })
    }
    res.json({ status: 'ok', timestamp: new Date().toISOString() })
  })

  app.get('/health/db', async (_req: Request, res: Response) => {
    try {
      const start = performance.now()
      await prisma.$queryRawUnsafe('SELECT 1')
      const latencyMs = Math.round((performance.now() - start) * 100) / 100
      dbKeepAlive?.recordActivity()
      res.json({
        status: 'ok',
        database: 'connected',
        latencyMs,
        timestamp: new Date().toISOString(),
      })
    } catch {
      res.status(503).json({
        status: 'degraded',
        database: 'disconnected',
        error: 'Database ping failed',
        timestamp: new Date().toISOString(),
      })
    }
  })

  // Auth routes: hardened application endpoints handled first; Better Auth endpoints guarded before toNodeHandler(auth)
  app.use('/api/auth', authRouter(prisma, jwtSecret, corsOrigin, storage))

  const trustedOriginCheck = requireTrustedOrigin(corsOrigin)
  app.use('/api/auth', async (req: Request, res: Response, next: NextFunction) => {
    const subPath = (req.path || '/').toLowerCase()

    // Block anonymous sign-up via Better Auth's built-in endpoint
    if (subPath === '/sign-up' || subPath.startsWith('/sign-up/')) {
      return res.status(403).json({ error: 'Registration is disabled. Contact your administrator.' })
    }

    // Guard Better Auth email sign-in: enforce trusted origin, block super_admin 2FA bypass, and enforce institution status
    if (subPath === '/sign-in/email' && req.method.toUpperCase() === 'POST') {
      return trustedOriginCheck(req, res, async () => {
        try {
          const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
          if (rawEmail) {
            const envSuper = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase()
            if (envSuper && rawEmail === envSuper) {
              return res.status(403).json({
                error: 'Super Administrator must authenticate via the 2-step verification portal.',
                code: 'SUPER_ADMIN_VERIFICATION_REQUIRED',
              })
            }
            const user = await prisma.user.findUnique({
              where: { email: rawEmail },
              include: { school: { select: SCHOOL_AUTH_SELECT } },
            })
            if (user) {
              if (user.role === 'super_admin') {
                return res.status(403).json({
                  error: 'Super Administrator must authenticate via the 2-step verification portal.',
                  code: 'SUPER_ADMIN_VERIFICATION_REQUIRED',
                })
              }
              if (!user.isActive) {
                return res.status(401).json({ error: 'Invalid credentials' })
              }
              if (user.school) {
                if (user.school.status === 'suspended') {
                  return res.status(403).json({
                    error: 'This institution has been suspended by the Super Administrator. Please contact support.',
                    code: 'INSTITUTION_SUSPENDED',
                  })
                }
                if (user.school.status === 'inactive') {
                  return res.status(403).json({
                    error: 'This institution account is inactive. Please contact support.',
                    code: 'INSTITUTION_INACTIVE',
                  })
                }
                if (user.school.expiresAt && new Date(user.school.expiresAt).getTime() < Date.now()) {
                  return res.status(403).json({
                    error: 'Subscription expired. Please contact administrator to renew your license.',
                    code: 'SUBSCRIPTION_EXPIRED',
                  })
                }
              }
            }
          }
          next()
        } catch {
          res.status(500).json({ error: 'Internal server error' })
        }
      })
    }

    // Block Better Auth built-in password reset for super_admin (must use SUPER_ADMIN_EMAIL-verified flow)
    if (
      (subPath.includes('forget-password') || subPath.includes('request-password-reset')) &&
      req.method.toUpperCase() === 'POST'
    ) {
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
      if (rawEmail) {
        const user = await prisma.user.findUnique({ where: { email: rawEmail }, select: { role: true } }).catch(() => null)
        if (user?.role === 'super_admin') {
          return res.status(403).json({ error: 'Use the Super Administrator verification flow to reset credentials.' })
        }
      }
    }

    next()
  })

  app.all('/api/auth', toNodeHandler(auth))
  app.all('/api/auth/*', toNodeHandler(auth))
  app.use('/api/teachers', teacherRouter(prisma, jwtSecret))
  app.use('/api/students', studentRouter(prisma, jwtSecret))
  app.use('/api/departments', departmentRouter(prisma, jwtSecret))
  app.use('/api/subjects', subjectRouter(prisma, jwtSecret))
  app.use('/api/designations', designationRouter(prisma, jwtSecret))
  app.use('/api/notices', noticeRouter(prisma, jwtSecret))
  app.use('/api/media', mediaRouter(prisma, jwtSecret, storage))
  app.use('/api/backup', backupRouter(prisma, jwtSecret))
  app.use('/api/license', licenseRouter(licenseSecret))
  app.use('/api/classes', classRouter(prisma, jwtSecret))
  app.use('/api/fees', feesRouter(prisma, jwtSecret))
  app.use('/api/store', storeRouter(prisma, jwtSecret))
  app.use('/api/transport', transportRouter(prisma, jwtSecret))
  app.use('/api/hostel', hostelRouter(prisma, jwtSecret))
  app.use('/api/others-income', othersIncomeRouter(prisma, jwtSecret))
  app.use('/api/expenses', expensesRouter(prisma, jwtSecret))
  app.use('/api/hr', hrRouter(prisma, jwtSecret))
  app.use('/api/exams', examsRouter(prisma, jwtSecret))
  app.use('/api/syllabus', syllabusRouter(prisma, jwtSecret))
  app.use('/api/assignments', assignmentsRouter(prisma, jwtSecret))
  app.use('/api/online', onlineRouter(prisma, jwtSecret))
  app.use('/api/attendance', attendanceRouter(prisma, jwtSecret))
  app.use('/api/library', libraryRouter(prisma, jwtSecret))
  app.use('/api/notifications', notificationsRouter(prisma, jwtSecret))
  app.use('/api/institution-payments', institutionPaymentsRouter(prisma, jwtSecret))
  app.use('/api/sms', smsRouter(prisma, jwtSecret))
  app.use('/api/storage-requests', storageRequestsRouter(prisma, jwtSecret, storage))

  const sRouter = schoolRouter(prisma, jwtSecret, storage)
  app.use('/api/schools', sRouter)
  app.use('/api/institutions', sRouter)
  app.use('/api/public/schools', sRouter)
  app.use('/api/public/institutions', sRouter)
  app.use('/api/superadmin/schools', sRouter)
  app.use('/api/superadmin/institutions', sRouter)

  // JSON 404 for unknown API paths
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found' })
  })

  // Centralized error handler — handle malformed JSON / oversized bodies cleanly without stack leaks
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Express identifies error handlers by the 4-arg signature
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (!res.headersSent && typeof err === 'object' && err !== null) {
      const e = err as { status?: number; statusCode?: number; type?: string }
      if (e.type === 'entity.parse.failed' || (err instanceof SyntaxError && e.status === 400)) {
        return res.status(400).json({ error: 'Invalid JSON request body' })
      }
      if (e.type === 'entity.too.large' || e.status === 413 || e.statusCode === 413) {
        return res.status(413).json({ error: 'Request payload too large' })
      }
    }
    console.error('[api] unhandled error:', err instanceof Error ? err.message : err)
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  return app
}
