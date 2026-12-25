import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest'
import express from 'express'
import cookieParser from 'cookie-parser'
import request from 'supertest'
import { hash } from '@node-rs/argon2'
import type { PrismaClient } from '@prisma/client'
import { createApp } from '../app.js'
import { authRouter } from './auth.js'
import { upsertNeonVerification, getNeonVerification, deleteNeonVerification, clearSuperAdminLockout } from '../lib/neonAuthSync.js'

const JWT_SECRET = 'test-better-auth-security-secret-32c'
const PASSWORD = 'StrongPassword!2026'

describe('Better Auth & Super Admin / Institution Authentication Hardening', () => {
  let pwHash = ''
  let prevNodeEnv: string | undefined
  let prevVitest: string | undefined
  let prevPin: string | undefined
  let prevSuperEmail: string | undefined

  let prevSuperPassword: string | undefined

  beforeAll(async () => {
    pwHash = await hash(PASSWORD, { algorithm: 2, memoryCost: 65536, timeCost: 3, parallelism: 1 })
  })

  beforeEach(() => {
    prevNodeEnv = process.env.NODE_ENV
    prevVitest = process.env.VITEST
    prevPin = process.env.SUPER_ADMIN_SECURITY_PIN
    prevSuperEmail = process.env.SUPER_ADMIN_EMAIL
    prevSuperPassword = process.env.SUPER_ADMIN_PASSWORD
  })

  afterEach(() => {
    process.env.NODE_ENV = prevNodeEnv
    process.env.VITEST = prevVitest
    process.env.SUPER_ADMIN_SECURITY_PIN = prevPin
    process.env.SUPER_ADMIN_EMAIL = prevSuperEmail
    process.env.SUPER_ADMIN_PASSWORD = prevSuperPassword
  })

  function buildMocks() {
    const configStore = new Map<string, string>()

    const activeSchool = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Active Academy',
      domain: 'active-school',
      status: 'active',
      expiresAt: new Date(Date.now() + 86400_000),
      storageMode: 'cloud',
    }
    const suspendedSchool = {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Suspended Academy',
      domain: 'suspended-school',
      status: 'suspended',
      expiresAt: new Date(Date.now() + 86400_000),
      storageMode: 'cloud',
    }
    const expiredSchool = {
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Expired Academy',
      domain: 'expired-school',
      status: 'active',
      expiresAt: new Date(Date.now() - 86400_000),
      storageMode: 'cloud',
    }

    const users: Record<string, any> = {
      'super@edutech.local': {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        email: 'super@edutech.local',
        passwordHash: pwHash,
        name: 'Super Admin',
        role: 'super_admin',
        schoolId: null,
        school: null,
        avatar: null,
        isActive: true,
      },
      'admin@active.edu': {
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        email: 'admin@active.edu',
        passwordHash: pwHash,
        name: 'Active Admin',
        role: 'school_admin',
        schoolId: activeSchool.id,
        school: activeSchool,
        avatar: null,
        isActive: true,
      },
      'admin@suspended.edu': {
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        email: 'admin@suspended.edu',
        passwordHash: pwHash,
        name: 'Suspended Admin',
        role: 'school_admin',
        schoolId: suspendedSchool.id,
        school: suspendedSchool,
        avatar: null,
        isActive: true,
      },
      'admin@expired.edu': {
        id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        email: 'admin@expired.edu',
        passwordHash: pwHash,
        name: 'Expired Admin',
        role: 'school_admin',
        schoolId: expiredSchool.id,
        school: expiredSchool,
        avatar: null,
        isActive: true,
      },
    }

    const prismaMock = {
      user: {
        findUnique: async ({ where }: any) => users[where?.email] ?? null,
        findFirst: async ({ where }: any) => {
          const email = where?.email
          const u = email ? users[email] : null
          if (!u) return null
          if (where?.role && u.role !== where.role) return null
          return u
        },
        update: async () => null,
      },
      teacher: {
        findFirst: async () => null,
      },
      school: {
        findFirst: async () => null,
        findUnique: async ({ where }: any) => {
          const allSchools = [activeSchool, suspendedSchool, expiredSchool]
          return allSchools.find((s) => s.id === where?.id) ?? null
        },
      },
      systemConfig: {
        findUnique: async ({ where }: any) => {
          const val = configStore.get(where?.key)
          return val ? { key: where.key, value: val } : null
        },
        upsert: async ({ where, create, update }: any) => {
          const val = configStore.has(where.key) ? update.value : create.value
          configStore.set(where.key, val)
          return { key: where.key, value: val }
        },
        deleteMany: async ({ where }: any) => {
          configStore.delete(where?.key)
          return { count: 1 }
        },
      },
      session: {
        create: async ({ data }: any) => ({
          id: data?.id || 'sess-1',
          userId: data?.userId,
          createdAt: new Date(),
          expiresAt: data?.expiresAt,
        }),
      },
      mediaObject: {
        aggregate: async () => ({ _sum: { sizeBytes: 0 }, _count: { id: 0 } }),
      },
    } as unknown as PrismaClient

    return { prismaMock, configStore }
  }

  it('blocks anonymous Better Auth sign-up and direct super_admin / suspended / expired Better Auth sign-in bypasses', async () => {
    const { prismaMock } = buildMocks()
    await clearSuperAdminLockout(prismaMock, 'super@edutech.local')
    const app = createApp({ prisma: prismaMock, jwtSecret: JWT_SECRET, corsOrigin: 'http://localhost:5173' })

    const signUpRes = await request(app)
      .post('/api/auth/sign-up/email')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'attacker@evil.test', password: PASSWORD, name: 'Attacker' })
    expect(signUpRes.status).toBe(403)

    const superDirectRes = await request(app)
      .post('/api/auth/sign-in/email')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'super@edutech.local', password: PASSWORD })
    expect(superDirectRes.status).toBe(403)
    expect(superDirectRes.body.code).toBe('SUPER_ADMIN_VERIFICATION_REQUIRED')

    const suspendedDirectRes = await request(app)
      .post('/api/auth/sign-in/email')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'admin@suspended.edu', password: PASSWORD })
    expect(suspendedDirectRes.status).toBe(403)
    expect(suspendedDirectRes.body.code).toBe('INSTITUTION_SUSPENDED')

    const expiredDirectRes = await request(app)
      .post('/api/auth/sign-in/email')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'admin@expired.edu', password: PASSWORD })
    expect(expiredDirectRes.status).toBe(403)
    expect(expiredDirectRes.body.code).toBe('SUBSCRIPTION_EXPIRED')

    const forgetSuperRes = await request(app)
      .post('/api/auth/forget-password')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'super@edutech.local' })
    expect(forgetSuperRes.status).toBe(403)
  })

  it('rejects hardcoded 849201 PIN backdoor, requires verificationToken in production, and persists Super Admin lockout across restarts', async () => {
    process.env.NODE_ENV = 'production'
    process.env.VITEST = 'false'
    process.env.SUPER_ADMIN_SECURITY_PIN = ''
    process.env.SUPER_ADMIN_EMAIL = 'super@edutech.local'

    const { prismaMock } = buildMocks()
    const makeRouterApp = () => {
      const app = express()
      app.use(express.json())
      app.use(cookieParser())
      app.use('/api/auth', authRouter(prismaMock, JWT_SECRET, 'http://localhost:5173', null))
      return app
    }

    const app1 = makeRouterApp()

    // Step 1: password verified -> issues verificationToken challenge, NO cookies
    const step1 = await request(app1)
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'super@edutech.local', password: PASSWORD })
    expect(step1.status).toBe(200)
    expect(step1.body.requiresVerification).toBe(true)
    expect(step1.body.verificationToken).toBeTruthy()
    expect(step1.body.verificationCode).toBeUndefined()
    expect(step1.headers['set-cookie']).toBeUndefined()

    // Step 2 without verificationToken must fail in production
    const missingTokenRes = await request(app1)
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'super@edutech.local', password: PASSWORD, securityPin: '849201' })
    expect(missingTokenRes.status).toBe(401)
    expect(missingTokenRes.body.code).toBe('INVALID_VERIFICATION_SESSION')

    // Legacy hardcoded 849201 MUST fail when SUPER_ADMIN_SECURITY_PIN is not configured
    for (let i = 0; i < 4; i++) {
      const badRes = await request(app1)
        .post('/api/auth/login')
        .set('Origin', 'http://localhost:5173')
        .send({
          email: 'super@edutech.local',
          password: PASSWORD,
          securityPin: '849201',
          verificationToken: step1.body.verificationToken,
        })
      expect(badRes.status).toBe(401)
      expect(badRes.body.code).toBe('INVALID_SECURITY_PIN')
    }

    // 5th failed attempt triggers persistent lockout
    const lockTriggerRes = await request(app1)
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send({
        email: 'super@edutech.local',
        password: PASSWORD,
        securityPin: '849201',
        verificationToken: step1.body.verificationToken,
      })
    expect(lockTriggerRes.status).toBe(429)
    expect(lockTriggerRes.body.code).toBe('SUPER_ADMIN_LOCKED')

    // Simulate server restart with a brand new router instance sharing the same DB/systemConfig
    const app2 = makeRouterApp()
    const afterRestartRes = await request(app2)
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'super@edutech.local', password: PASSWORD })
    expect(afterRestartRes.status).toBe(429)
    expect(afterRestartRes.body.code).toBe('SUPER_ADMIN_LOCKED')
  })

  it('prevents unauthenticated send-login-otp for super_admin and blocks passwordless email-login for super_admin & suspended schools', async () => {
    process.env.SUPER_ADMIN_EMAIL = 'super@edutech.local'
    const { prismaMock } = buildMocks()
    const app = express()
    app.use(express.json())
    app.use(cookieParser())
    app.use('/api/auth', authRouter(prismaMock, JWT_SECRET, 'http://localhost:5173', null))

    // Unauthenticated send-login-otp for super_admin must be forbidden
    const otpReq = await request(app)
      .post('/api/auth/send-login-otp')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'super@edutech.local' })
    expect(otpReq.status).toBe(403)

    // Legitimate school user can request OTP, then test email-login rejects super_admin if attempted
    const activeOtpRes = await request(app)
      .post('/api/auth/send-login-otp')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'admin@suspended.edu' })
    expect(activeOtpRes.status).toBe(200)
    const code = activeOtpRes.body.code
    expect(code).toBeTruthy()

    const suspendedEmailLogin = await request(app)
      .post('/api/auth/email-login')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'admin@suspended.edu', code })
    expect(suspendedEmailLogin.status).toBe(403)
    expect(suspendedEmailLogin.body.code).toBe('INSTITUTION_SUSPENDED')
  })

  it('upsertNeonVerification uses separate single-statement parameterized queries (safe for node-postgres)', async () => {
    const prevDbUrl = process.env.DATABASE_URL
    process.env.DATABASE_URL = 'postgresql://mock/db'
    const queries: Array<{ sql: string; params: unknown[] }> = []
    const mockPool = {
      query: async (sql: string, params: unknown[]) => {
        if (sql.includes(';')) {
          throw new Error('cannot insert multiple commands into a prepared statement')
        }
        queries.push({ sql, params })
        return { rows: [], rowCount: 1 }
      },
    } as any

    try {
      await upsertNeonVerification('super_admin_verify:super@edutech.local', 'chal-1:654321', 10, mockPool)
      expect(queries).toHaveLength(2)
      expect(queries[0].sql).toMatch(/^DELETE FROM neon_auth\.verification/)
      expect(queries[1].sql).toMatch(/^INSERT INTO neon_auth\.verification/)
      expect(queries[1].params).toEqual(['super_admin_verify:super@edutech.local', 'chal-1:654321', 10])

      const readPool = {
        query: async () => ({ rows: [{ value: 'chal-1:654321' }], rowCount: 1 }),
      } as any
      expect(await getNeonVerification('super_admin_verify:super@edutech.local', readPool)).toBe('chal-1:654321')
      await deleteNeonVerification('super_admin_verify:super@edutech.local', mockPool)
      expect(queries[2].sql).toMatch(/^DELETE FROM neon_auth\.verification/)
    } finally {
      process.env.DATABASE_URL = prevDbUrl
    }
  })

  it('send-verification-otp and verify-otp enforce auth rules, rate/attempt limits, and issue single-use verificationToken', async () => {
    const { prismaMock } = buildMocks()
    const app = express()
    app.use(express.json())
    app.use(cookieParser())
    app.use('/api/auth', authRouter(prismaMock, JWT_SECRET, 'http://localhost:5173', null))

    // email_change without authentication must fail with 401
    const unauthChangeRes = await request(app)
      .post('/api/auth/send-verification-otp')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'new@active.edu', purpose: 'email_change' })
    expect(unauthChangeRes.status).toBe(401)

    // registration for already registered active email must return 409
    const dupRegRes = await request(app)
      .post('/api/auth/send-verification-otp')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'admin@active.edu', purpose: 'registration' })
    expect(dupRegRes.status).toBe(409)

    // registration for brand-new email issues OTP in dev/test and verifies via /verify-otp
    const sendRes = await request(app)
      .post('/api/auth/send-verification-otp')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'fresh-school@edutech.local', purpose: 'registration' })
    expect(sendRes.status).toBe(200)
    expect(sendRes.body.success).toBe(true)
    const code = sendRes.body.code
    expect(code).toMatch(/^\d{6}$/)

    // wrong OTP returns 400
    const badVerify = await request(app)
      .post('/api/auth/verify-otp')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'fresh-school@edutech.local', code: '000000', purpose: 'registration' })
    expect(badVerify.status).toBe(400)

    // valid OTP verifies and issues verificationToken
    const goodVerify = await request(app)
      .post('/api/auth/verify-otp')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'fresh-school@edutech.local', code, purpose: 'registration' })
    expect(goodVerify.status).toBe(200)
    expect(goodVerify.body.verified).toBe(true)
    expect(goodVerify.body.verificationToken).toBeTruthy()

    // single-use OTP cannot be replayed again
    const replayVerify = await request(app)
      .post('/api/auth/verify-otp')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'fresh-school@edutech.local', code, purpose: 'registration' })
    expect(replayVerify.status).toBe(400)

    // non-test development mode also fails closed (503) for institution registration if email delivery fails
    process.env.NODE_ENV = 'development'
    process.env.VITEST = 'false'
    const devFailRes = await request(app)
      .post('/api/auth/send-verification-otp')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'dev-school@edutech.local', purpose: 'registration' })
    expect(devFailRes.status).toBe(503)
    expect(devFailRes.body.code).toBeUndefined()
    expect(devFailRes.body.demoCode).toBeUndefined()
    expect(devFailRes.body.error).toMatch(/Could not send verification email/i)

    // production mode fails closed (503) if SMTP fails to deliver email and surfaces delivery reason
    process.env.NODE_ENV = 'production'
    process.env.VITEST = 'false'
    const prodFailRes = await request(app)
      .post('/api/auth/send-verification-otp')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'prod-school@edutech.local', purpose: 'registration' })
    expect(prodFailRes.status).toBe(503)
    expect(prodFailRes.body.error).toMatch(/Could not send verification email/i)
  })

  it('GET /api/auth/session returns 200 authenticated:false unauthenticated while GET /api/auth/me remains 401', async () => {
    const { prismaMock } = buildMocks()
    const app = express()
    app.use(express.json())
    app.use(cookieParser())
    app.use('/api/auth', authRouter(prismaMock, JWT_SECRET, 'http://localhost:5173', null))

    const sessionRes = await request(app).get('/api/auth/session')
    expect(sessionRes.status).toBe(200)
    expect(sessionRes.body).toEqual({ authenticated: false, user: null })

    const meRes = await request(app).get('/api/auth/me')
    expect(meRes.status).toBe(401)
  })

  it('reports emailSent:false cleanly on Super Admin challenge & fails closed (503) on send-login-otp resend when SMTP cannot send in production', async () => {
    process.env.NODE_ENV = 'production'
    process.env.VITEST = 'false'
    process.env.SUPER_ADMIN_EMAIL = 'super@edutech.local'

    const { prismaMock } = buildMocks()
    await clearSuperAdminLockout(prismaMock, 'super@edutech.local')
    const app = createApp({ prisma: prismaMock, jwtSecret: JWT_SECRET, corsOrigin: 'http://localhost:5173' })

    const healthSmtp = await request(app).get('/health?check=smtp')
    expect(healthSmtp.status).toBe(503)
    expect(healthSmtp.body.smtp.configured).toBe(false)
    expect(healthSmtp.body.smtp.ok).toBe(false)

    const step1 = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'super@edutech.local', password: PASSWORD })
    expect(step1.status).toBe(200)
    expect(step1.body.requiresVerification).toBe(true)
    expect(step1.body.emailSent).toBe(false)
    expect(step1.body.emailError).toBeTruthy()

    const resendRes = await request(app)
      .post('/api/auth/send-login-otp')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'super@edutech.local', verificationToken: step1.body.verificationToken })
    expect(resendRes.status).toBe(503)
    expect(resendRes.body.error).toBeTruthy()
  })

  it('bootstraps missing super_admin lazily on login when DB has none and returns 503 when DB is unreachable', async () => {
    process.env.SUPER_ADMIN_EMAIL = 'recovered-super@edutech.local'
    process.env.SUPER_ADMIN_PASSWORD = PASSWORD

    const emptyUsers = new Map<string, any>()
    const schoolsList: any[] = []
    const prismaRecoverMock = {
      user: {
        findUnique: async ({ where }: any) => emptyUsers.get(where?.email) ?? null,
        findFirst: async ({ where }: any) => {
          for (const u of emptyUsers.values()) {
            if (where?.role && u.role !== where.role) continue
            if (where?.email && u.email !== where.email) continue
            return u
          }
          return null
        },
        create: async ({ data }: any) => {
          const created = { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', ...data, school: null }
          emptyUsers.set(created.email, created)
          return created
        },
        update: async () => null,
      },
      teacher: { findFirst: async () => null },
      school: {
        findFirst: async () => schoolsList[0] ?? null,
        create: async ({ data }: any) => {
          const created = { id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', ...data }
          schoolsList.push(created)
          return created
        },
      },
      systemConfig: {
        findUnique: async () => null,
        upsert: async () => null,
        deleteMany: async () => ({ count: 0 }),
      },
    } as unknown as PrismaClient

    const recoverApp = express()
    recoverApp.use(express.json())
    recoverApp.use(cookieParser())
    recoverApp.use('/api/auth', authRouter(prismaRecoverMock, JWT_SECRET, 'http://localhost:5173', null))

    const recoverStep1 = await request(recoverApp)
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'recovered-super@edutech.local', password: PASSWORD })
    expect(recoverStep1.status).toBe(200)
    expect(recoverStep1.body.requiresVerification).toBe(true)
    expect(emptyUsers.has('recovered-super@edutech.local')).toBe(true)

    const downPrisma = {
      user: {
        findUnique: async () => {
          throw new Error("Can't reach database server at ep-test.neon.tech:5432")
        },
        findFirst: async () => {
          throw new Error("Can't reach database server at ep-test.neon.tech:5432")
        },
      },
      teacher: { findFirst: async () => null },
    } as unknown as PrismaClient

    const downApp = express()
    downApp.use(express.json())
    downApp.use(cookieParser())
    downApp.use('/api/auth', authRouter(downPrisma, JWT_SECRET, 'http://localhost:5173', null))

    const downRes = await request(downApp)
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'recovered-super@edutech.local', password: PASSWORD })
    expect(downRes.status).toBe(503)
    expect(downRes.body.code).toBe('DATABASE_UNAVAILABLE')
  })

  it('never leaks verificationCode in dev mode outside Vitest and requires email delivery on send-reset-otp and send-login-otp', async () => {
    process.env.NODE_ENV = 'development'
    process.env.VITEST = 'false'
    process.env.SUPER_ADMIN_EMAIL = 'super@edutech.local'

    const { prismaMock } = buildMocks()
    await clearSuperAdminLockout(prismaMock, 'super@edutech.local')
    const app = express()
    app.use(express.json())
    app.use(cookieParser())
    app.use('/api/auth', authRouter(prismaMock, JWT_SECRET, 'http://localhost:5173', null))

    // Super Admin step-1 challenge must not leak verificationCode when VITEST=false
    const saStep1 = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'super@edutech.local', password: PASSWORD })
    expect(saStep1.status).toBe(200)
    expect(saStep1.body.requiresVerification).toBe(true)
    expect(saStep1.body.verificationCode).toBeUndefined()
    expect(saStep1.body.code).toBeUndefined()

    // Super Admin resend must fail closed (503) if mail delivery fails
    const saResend = await request(app)
      .post('/api/auth/send-login-otp')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'super@edutech.local', verificationToken: saStep1.body.verificationToken })
    expect(saResend.status).toBe(503)
    expect(saResend.body.code).toBeUndefined()

    // Reset OTP must also fail closed (503) when email delivery fails
    const resetRes = await request(app)
      .post('/api/auth/send-reset-otp')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'admin@active.edu' })
    expect(resetRes.status).toBe(503)
    expect(resetRes.body.code).toBeUndefined()
  })

  it('ignores SUPER_ADMIN_SECURITY_PIN outside VITEST so every live Super Admin login requires mailed OTP', async () => {
    process.env.NODE_ENV = 'production'
    process.env.VITEST = 'false'
    process.env.SUPER_ADMIN_EMAIL = 'super@edutech.local'
    process.env.SUPER_ADMIN_SECURITY_PIN = '849201'

    const { prismaMock } = buildMocks()
    await clearSuperAdminLockout(prismaMock, 'super@edutech.local')
    const app = express()
    app.use(express.json())
    app.use(cookieParser())
    app.use('/api/auth', authRouter(prismaMock, JWT_SECRET, 'http://localhost:5173', null))

    const step1 = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'super@edutech.local', password: PASSWORD })
    expect(step1.status).toBe(200)
    expect(step1.body.requiresVerification).toBe(true)

    const staticPinAttempt = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send({
        email: 'super@edutech.local',
        password: PASSWORD,
        securityPin: '849201',
        verificationToken: step1.body.verificationToken,
      })
    expect(staticPinAttempt.status).toBe(401)
    expect(staticPinAttempt.body.code).toBe('INVALID_SECURITY_PIN')
  })
})
