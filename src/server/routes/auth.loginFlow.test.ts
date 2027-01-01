// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { authRouter } from './auth'
import { hashPassword } from '../lib/password'
import { Router, handleAppRequest } from '../webRouter'
import { resetAllCircuitBreakers } from '../lib/circuitBreaker'

describe('auth login flow: institution direct login vs super_admin email OTP via Resend', () => {
  const jwtSecret = 'test-jwt-secret-key-minimum-32-chars-long'
  const origFetch = globalThis.fetch
  const prevEnv = {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM: process.env.RESEND_FROM,
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    SUPER_ADMIN_EMAIL: process.env.SUPER_ADMIN_EMAIL,
    COOKIE_SECURE: process.env.COOKIE_SECURE,
  }

  beforeEach(() => {
    resetAllCircuitBreakers()
    process.env.RESEND_API_KEY = 're_test_login_123'
    process.env.RESEND_FROM = 'SOMONNOY <onboarding@resend.dev>'
    process.env.EMAIL_PROVIDER = 'resend'
    process.env.SUPER_ADMIN_EMAIL = 'super@somonnoy.edu.bd'
    process.env.COOKIE_SECURE = 'true'
  })

  afterEach(() => {
    globalThis.fetch = origFetch
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
    vi.restoreAllMocks()
  })

  it('logs in an institution admin directly with email/password without OTP step', async () => {
    const passHash = await hashPassword('SchoolPass123!')
    const school = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Demo Academy',
      domain: 'demo-academy',
      status: 'active',
      plan: 'standard',
      expiresAt: null,
      smsAllocated: 0,
      smsUsed: 0,
      smsBalance: 0,
    }
    const instAdmin = {
      id: '22222222-2222-4222-8222-222222222222',
      email: 'admin@demo-academy.edu.bd',
      name: 'Principal',
      role: 'school_admin',
      isActive: true,
      passwordHash: passHash,
      schoolId: school.id,
      school,
      theme: null,
      themeUpdatedAt: 0,
    }

    const prismaMock = {
      user: {
        findUnique: vi.fn().mockResolvedValue(instAdmin),
        findFirst: vi.fn().mockResolvedValue(instAdmin),
        update: vi.fn().mockResolvedValue(instAdmin),
      },
      session: {
        create: vi.fn().mockResolvedValue({ id: 'sess-1' }),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      mediaObject: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { sizeBytes: 0 }, _count: { id: 0 } }),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({}),
      },
    } as any

    const app = Router()
    app.use('/api/auth', authRouter(prismaMock, jwtSecret, 'http://localhost:3000'))

    const res = await handleAppRequest(
      new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': 'Mozilla/5.0',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({
          email: 'admin@demo-academy.edu.bd',
          password: 'SchoolPass123!',
          institution: 'demo-academy',
        }),
      }),
      app
    )

    expect(res.status).toBe(200)
    const body = (await res.json()) as any
    expect(body.requiresVerification).toBeUndefined()
    expect(body.user.email).toBe('admin@demo-academy.edu.bd')
    expect(body.user.role).toBe('school_admin')
    expect(res.headers.get('set-cookie')).toContain('edutech_sid=')
  })

  it('requires Resend email OTP verification for super_admin login before issuing session', async () => {
    const passHash = await hashPassword('SuperSecretPass123!')
    const platformSchool = {
      id: '33333333-3333-4333-8333-333333333333',
      name: 'EduTech Platform',
      domain: 'edutech',
      status: 'active',
      plan: 'enterprise',
      expiresAt: null,
      smsAllocated: 0,
      smsUsed: 0,
      smsBalance: 0,
    }
    const superUser = {
      id: '44444444-4444-4444-8444-444444444444',
      email: 'super@somonnoy.edu.bd',
      name: 'Super Admin',
      role: 'super_admin',
      isActive: true,
      passwordHash: passHash,
      schoolId: platformSchool.id,
      school: platformSchool,
      theme: null,
      themeUpdatedAt: 0,
    }

    let emailedCode = ''
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === 'https://api.resend.com/emails') {
        const payload = JSON.parse(String(init?.body || '{}'))
        const match = String(payload.text || '').match(/\b(\d{6})\b/)
        emailedCode = match ? match[1] : ''
        return new Response(JSON.stringify({ id: 'resend-msg-1' }), { status: 200 })
      }
      return new Response('{}', { status: 200 })
    })
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const prismaMock = {
      user: {
        findUnique: vi.fn().mockResolvedValue(superUser),
        findFirst: vi.fn().mockResolvedValue(superUser),
        update: vi.fn().mockResolvedValue(superUser),
      },
      school: {
        findFirst: vi.fn().mockResolvedValue(platformSchool),
      },
      systemConfig: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockResolvedValue({}),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      session: {
        create: vi.fn().mockResolvedValue({ id: 'sa-sess-1' }),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      mediaObject: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { sizeBytes: 0 }, _count: { id: 0 } }),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({}),
      },
    } as any

    const app = Router()
    app.use('/api/auth', authRouter(prismaMock, jwtSecret, 'http://localhost:3000'))

    // Step 1: password only -> must issue OTP challenge via Resend and NOT log in yet
    const step1 = await handleAppRequest(
      new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': 'Mozilla/5.0',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({
          email: 'super@somonnoy.edu.bd',
          password: 'SuperSecretPass123!',
        }),
      }),
      app
    )

    expect(step1.status).toBe(200)
    const step1Body = (await step1.json()) as any
    expect(step1Body.requiresVerification).toBe(true)
    expect(step1Body.emailSent).toBe(true)
    expect(step1Body.verificationToken).toBeTruthy()
    expect(step1.headers.get('set-cookie')).toBeNull()
    expect(emailedCode).toMatch(/^\d{6}$/)

    // Step 2 (wrong OTP) -> rejected
    const badStep2 = await handleAppRequest(
      new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': 'Mozilla/5.0',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({
          email: 'super@somonnoy.edu.bd',
          password: 'SuperSecretPass123!',
          securityPin: '000000',
          verificationToken: step1Body.verificationToken,
        }),
      }),
      app
    )
    expect(badStep2.status).toBe(401)

    // Step 3 (valid emailed OTP) -> authenticated
    const step2 = await handleAppRequest(
      new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': 'Mozilla/5.0',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({
          email: 'super@somonnoy.edu.bd',
          password: 'SuperSecretPass123!',
          securityPin: emailedCode,
          verificationToken: step1Body.verificationToken,
        }),
      }),
      app
    )
    expect(step2.status).toBe(200)
    const step2Body = (await step2.json()) as any
    expect(step2Body.user.role).toBe('super_admin')
    expect(step2.headers.get('set-cookie')).toContain('edutech_sid=')
  })

  it('returns 503 LEGACY_PASSWORD_MIGRATION_REQUIRED on Cloudflare Free runtime for legacy argon2 hashes instead of timing out with 500', async () => {
    const cfSym = Symbol.for('__cloudflare-context__')
    const prevCf = (globalThis as Record<symbol, unknown>)[cfSym]
    const prevAllow = process.env.ALLOW_CF_ARGON2_JS
    ;(globalThis as Record<symbol, unknown>)[cfSym] = { ctx: {} }
    delete process.env.ALLOW_CF_ARGON2_JS

    try {
      const school = {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Legacy Academy',
        domain: 'legacy-academy',
        status: 'active',
        plan: 'standard',
        expiresAt: null,
        smsAllocated: 0,
        smsUsed: 0,
        smsBalance: 0,
      }
      const legacyUser = {
        id: '22222222-2222-4222-8222-222222222222',
        email: 'admin@legacy.edu.bd',
        name: 'Legacy Principal',
        role: 'school_admin',
        isActive: true,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=1$MTIzNDU2Nzg5MDEyMzQ1Ng$V0gExW/CnzS9D/1tbS6Cxhxg9MULu1dT1WdUWaCCQ40',
        schoolId: school.id,
        school,
        theme: null,
        themeUpdatedAt: 0,
      }
      const prismaMock = {
        user: {
          findUnique: vi.fn().mockResolvedValue(legacyUser),
          findFirst: vi.fn().mockResolvedValue(legacyUser),
        },
      } as any

      const app = Router()
      app.use('/api/auth', authRouter(prismaMock, jwtSecret, 'http://localhost:3000'))

      const res = await handleAppRequest(
        new Request('http://localhost/api/auth/login', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': 'Mozilla/5.0',
            origin: 'http://localhost:3000',
          },
          body: JSON.stringify({
            email: 'admin@legacy.edu.bd',
            password: 'AnyPassword123!',
            institution: 'legacy-academy',
          }),
        }),
        app
      )

      expect(res.status).toBe(503)
      const body = (await res.json()) as any
      expect(body.code).toBe('LEGACY_PASSWORD_MIGRATION_REQUIRED')
    } finally {
      if (prevCf === undefined) delete (globalThis as Record<symbol, unknown>)[cfSym]
      else (globalThis as Record<symbol, unknown>)[cfSym] = prevCf
      if (prevAllow === undefined) delete process.env.ALLOW_CF_ARGON2_JS
      else process.env.ALLOW_CF_ARGON2_JS = prevAllow
    }
  })
})
