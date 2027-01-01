import crypto from 'node:crypto'
import type { PrismaClient } from '@prisma/client'
import { Router, rateLimit, type AppRequest as Request, type AppResponse as Response, type AppRouter, type NextFunction, type RouteHandler } from './webRouter'
import { csrfProtection } from './middleware/csrf'
import { blockAutomatedBots } from './middleware/botProtection'
import { LAN_OR_LOCAL_ORIGIN_RE, requireTrustedOrigin } from './middleware/origin'
import { SCHOOL_AUTH_SELECT } from './lib/resolveSchool'
import { authPoolProxy } from './lib/dbContext'
import type { MediaStorage } from './storage'
import type { DbKeepAlive } from './lib/db-keepalive'

function lazyRouter(loader: () => Promise<AppRouter>): RouteHandler {
  let promise: Promise<AppRouter> | null = null
  return async (req: Request, res: Response, next: NextFunction) => {
    promise ??= loader().catch((err) => {
      promise = null
      throw err
    })
    const subRouter = await promise
    const subErr = await subRouter.dispatch(req, res)
    if (subErr !== undefined) {
      return next(subErr)
    }
    if (!res.writableEnded) {
      next()
    }
  }
}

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

  app.use('/api', blockAutomatedBots())
  app.use('/api', csrfProtection)

  app.get('/health', async (req: Request, res: Response) => {
    if (req.query.check === 'db') {
      try {
        const start = performance.now()
        if (process.env.DATABASE_URL) {
          await authPoolProxy.query('SELECT 1')
        } else {
          await prisma.$queryRawUnsafe('SELECT 1')
        }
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
      const { getSmtpStatus, verifySmtpConnection } = await import('./lib/mailer')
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
      if (process.env.DATABASE_URL) {
        await authPoolProxy.query('SELECT 1')
      } else {
        await prisma.$queryRawUnsafe('SELECT 1')
      }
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

  app.use('/api/auth', lazyRouter(() => import('./routes/auth').then((m) => m.authRouter(prisma, jwtSecret, corsOrigin, storage))))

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
    const { auth } = await import('./lib/better-auth')
    const baRes = await auth.handler(req.rawRequest)
    res.sendResponse(baRes)
  }
  app.all('/api/auth', betterAuthHandler)
  app.all('/api/auth/*', betterAuthHandler)

  app.use('/api/teachers', lazyRouter(() => import('./routes/teachers').then((m) => m.teacherRouter(prisma, jwtSecret))))
  app.use('/api/students', lazyRouter(() => import('./routes/students').then((m) => m.studentRouter(prisma, jwtSecret))))
  app.use('/api/departments', lazyRouter(() => import('./routes/departments').then((m) => m.departmentRouter(prisma, jwtSecret))))
  app.use('/api/subjects', lazyRouter(() => import('./routes/subjects').then((m) => m.subjectRouter(prisma, jwtSecret))))
  app.use('/api/designations', lazyRouter(() => import('./routes/designations').then((m) => m.designationRouter(prisma, jwtSecret))))
  app.use('/api/notices', lazyRouter(() => import('./routes/notices').then((m) => m.noticeRouter(prisma, jwtSecret))))
  app.use('/api/media', lazyRouter(() => import('./routes/media').then((m) => m.mediaRouter(prisma, jwtSecret, storage))))
  app.use('/api/backup', lazyRouter(() => import('./routes/backup').then((m) => m.backupRouter(prisma, jwtSecret))))
  app.use('/api/license', lazyRouter(() => import('./routes/license').then((m) => m.licenseRouter(licenseSecret))))
  app.use('/api/classes', lazyRouter(() => import('./routes/classes').then((m) => m.classRouter(prisma, jwtSecret))))
  app.use('/api/fees', lazyRouter(() => import('./routes/fees').then((m) => m.feesRouter(prisma, jwtSecret))))
  app.use('/api/store', lazyRouter(() => import('./routes/store').then((m) => m.storeRouter(prisma, jwtSecret))))
  app.use('/api/transport', lazyRouter(() => import('./routes/transport').then((m) => m.transportRouter(prisma, jwtSecret))))
  app.use('/api/hostel', lazyRouter(() => import('./routes/hostel').then((m) => m.hostelRouter(prisma, jwtSecret))))
  app.use('/api/others-income', lazyRouter(() => import('./routes/othersIncome').then((m) => m.othersIncomeRouter(prisma, jwtSecret))))
  app.use('/api/expenses', lazyRouter(() => import('./routes/expenses').then((m) => m.expensesRouter(prisma, jwtSecret))))
  app.use('/api/hr', lazyRouter(() => import('./routes/hr').then((m) => m.hrRouter(prisma, jwtSecret))))
  app.use('/api/exams', lazyRouter(() => import('./routes/exams').then((m) => m.examsRouter(prisma, jwtSecret))))
  app.use('/api/syllabus', lazyRouter(() => import('./routes/syllabus').then((m) => m.syllabusRouter(prisma, jwtSecret))))
  app.use('/api/assignments', lazyRouter(() => import('./routes/assignments').then((m) => m.assignmentsRouter(prisma, jwtSecret))))
  app.use('/api/online', lazyRouter(() => import('./routes/online').then((m) => m.onlineRouter(prisma, jwtSecret))))
  app.use('/api/attendance', lazyRouter(() => import('./routes/attendance').then((m) => m.attendanceRouter(prisma, jwtSecret))))
  app.use('/api/library', lazyRouter(() => import('./routes/library').then((m) => m.libraryRouter(prisma, jwtSecret))))
  app.use('/api/notifications', lazyRouter(() => import('./routes/notifications').then((m) => m.notificationsRouter(prisma, jwtSecret))))
  app.use('/api/institution-payments', lazyRouter(() => import('./routes/institutionPayments').then((m) => m.institutionPaymentsRouter(prisma, jwtSecret))))
  app.use('/api/sms', lazyRouter(() => import('./routes/sms').then((m) => m.smsRouter(prisma, jwtSecret))))
  app.use('/api/storage-requests', lazyRouter(() => import('./routes/storageRequests').then((m) => m.storageRequestsRouter(prisma, jwtSecret, storage))))

  const lazySchoolHandler = lazyRouter(() => import('./routes/schools').then((m) => m.schoolRouter(prisma, jwtSecret, storage)))
  app.use('/api/schools', lazySchoolHandler)
  app.use('/api/institutions', lazySchoolHandler)
  app.use('/api/public/schools', lazySchoolHandler)
  app.use('/api/public/institutions', lazySchoolHandler)
  app.use('/api/superadmin/schools', lazySchoolHandler)
  app.use('/api/superadmin/institutions', lazySchoolHandler)

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found' })
  })

  return app
}
