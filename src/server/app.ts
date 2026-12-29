import crypto from 'node:crypto'
import type { PrismaClient } from '@prisma/client'
import { Router, rateLimit, type AppRequest as Request, type AppResponse as Response, type AppRouter, type NextFunction } from './webRouter'
import { auth } from './lib/better-auth'
import { authRouter } from './routes/auth'
import { teacherRouter } from './routes/teachers'
import { departmentRouter } from './routes/departments'
import { subjectRouter } from './routes/subjects'
import { designationRouter } from './routes/designations'
import { noticeRouter } from './routes/notices'
import { mediaRouter } from './routes/media'
import { schoolRouter } from './routes/schools'
import { studentRouter } from './routes/students'
import { backupRouter } from './routes/backup'
import { licenseRouter } from './routes/license'
import { classRouter } from './routes/classes'
import { feesRouter } from './routes/fees'
import { storeRouter } from './routes/store'
import { transportRouter } from './routes/transport'
import { hostelRouter } from './routes/hostel'
import { othersIncomeRouter } from './routes/othersIncome'
import { expensesRouter } from './routes/expenses'
import { hrRouter } from './routes/hr'
import { examsRouter } from './routes/exams'
import { syllabusRouter } from './routes/syllabus'
import { assignmentsRouter } from './routes/assignments'
import { onlineRouter } from './routes/online'
import { attendanceRouter } from './routes/attendance'
import { libraryRouter } from './routes/library'
import { notificationsRouter } from './routes/notifications'
import { institutionPaymentsRouter } from './routes/institutionPayments'
import { smsRouter } from './routes/sms'
import { storageRequestsRouter } from './routes/storageRequests'
import { csrfProtection } from './middleware/csrf'
import { LAN_OR_LOCAL_ORIGIN_RE, requireTrustedOrigin } from './middleware/origin'
import { SCHOOL_AUTH_SELECT } from './lib/resolveSchool'
import type { MediaStorage } from './storage'
import type { DbKeepAlive } from './lib/db-keepalive'
import { getSmtpStatus, verifySmtpConnection } from './lib/mailer'

export interface AppOptions {
  prisma: PrismaClient
  jwtSecret: string
  corsOrigin: string
  storage?: MediaStorage | null
  licenseSecret?: string
  dbKeepAlive?: DbKeepAlive
  enableCompression?: boolean
}

export function createApp({
  prisma,
  jwtSecret,
  corsOrigin,
  storage = null,
  licenseSecret = '',
  dbKeepAlive,
}: AppOptions): AppRouter {
  const app = Router()

  const allowedOrigins = corsOrigin
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  const allowPrivateOrigins = process.env.ALLOW_PRIVATE_ORIGINS === 'true'

  // Security headers + CORS middleware (Web Standard)
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')

    const origin = req.headers.origin
    if (origin) {
      const lower = origin.toLowerCase()
      const sameHost = req.headers.host && lower.endsWith(`://${req.headers.host.toLowerCase()}`)
      if (
        sameHost ||
        allowedOrigins.includes(lower) ||
        (allowPrivateOrigins && LAN_OR_LOCAL_ORIGIN_RE.test(lower))
      ) {
        res.setHeader('Access-Control-Allow-Origin', origin)
        res.setHeader('Access-Control-Allow-Credentials', 'true')
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS,HEAD')
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Authorization, X-CSRF-Token, X-School-Id'
        )
        res.setHeader('Vary', 'Origin')
      }
    }

    if (req.method === 'OPTIONS') {
      return res.status(204).end()
    }
    next()
  })

  app.use(
    rateLimit({
      windowMs: 60 * 1000,
      limit: Number(process.env.RATE_LIMIT_GLOBAL_PER_MIN || 6000),
      keyGenerator: (req) => {
        const sid =
          req.cookies?.edutech_sid ||
          req.cookies?.['__Secure-better-auth.session_token'] ||
          req.cookies?.['better-auth.session_token']
        if (sid) {
          return `sess:${crypto.createHash('sha256').update(sid).digest('hex').slice(0, 16)}`
        }
        return `ip:${req.ip || 'unknown'}`
      },
      standardHeaders: true,
      message: { error: 'Too many requests, please try again later' },
    })
  )

  if (dbKeepAlive) {
    app.use(dbKeepAlive.createActivityMiddleware())
  }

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
      } catch (err) {
        console.error('[health/db] ping failed:', err instanceof Error ? err.message : err)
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

  app.use('/api/auth', authRouter(prisma, jwtSecret, corsOrigin, storage))

  const trustedOriginCheck = requireTrustedOrigin(corsOrigin)
  app.use('/api/auth', async (req: Request, res: Response, next: NextFunction) => {
    const subPath = (req.path || '/').toLowerCase()

    if (subPath === '/sign-up' || subPath.startsWith('/sign-up/')) {
      return res.status(403).json({ error: 'Registration is disabled. Contact your administrator.' })
    }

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

    if (
      (subPath.includes('forget-password') || subPath.includes('request-password-reset')) &&
      req.method.toUpperCase() === 'POST'
    ) {
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
      if (rawEmail) {
        const user = await prisma.user
          .findUnique({ where: { email: rawEmail }, select: { role: true } })
          .catch(() => null)
        if (user?.role === 'super_admin') {
          return res.status(403).json({ error: 'Use the Super Administrator verification flow to reset credentials.' })
        }
      }
    }

    next()
  })

  const betterAuthHandler = async (req: Request, res: Response) => {
    const baRes = await auth.handler(req.rawRequest)
    res.sendResponse(baRes)
  }
  app.all('/api/auth', betterAuthHandler)
  app.all('/api/auth/*', betterAuthHandler)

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

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found' })
  })

  return app
}
