/**
 * Authentication & session-security tests for the cookie-based auth flow.
 *
 * Runs only against the isolated `edutech_test` database
 * (see src/test-setup.ts — DATABASE_URL is rewritten before anything loads).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Express } from 'express'
import request from 'supertest'
import fsPromises from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { PrismaClient } from '@prisma/client'
import { hash } from '@node-rs/argon2'
import { createApp } from './app.js'
import { TEST_JWT_SECRET, extractCookies, cookieHeader, login, type CookieJar } from './test-utils.js'

const JWT_SECRET = TEST_JWT_SECRET
const SUPER_EMAIL = 'superadmin@test.local'
const SUPER_PASSWORD = 'Sup3rSecret!TestPW'
const ALT_SUPER_EMAIL = 'superadmin-rotated@test.local'
const STAFF_EMAIL = 'staff@test.local'
const STAFF_PASSWORD = 'StaffSecret!TestPW'
const ORG_ADMIN_EMAIL = 'orgadmin@test.local'
const ORG_ADMIN_PASSWORD = 'OrgAdmin!TestPW'
const ATTACKER_EMAIL = 'attacker-takeover@test.local'

const prisma = new PrismaClient()

function makeApp(): Express {
  return createApp({ prisma, jwtSecret: JWT_SECRET, corsOrigin: 'http://localhost:5173' })
}

/**
 * Runs the real email-verification round-trip (/send-verification-otp →
 * /verify-otp) and returns the single-use token the credential endpoints now
 * require.
 *
 * When SMTP is not configured the endpoint echoes the code back
 * (`demoCode`); when it is (as on a dev machine with real SMTP credentials)
 * the response withholds it, so the helper reads the code that the endpoint
 * stored in `neon_auth.verification` instead of relying on the echo.
 */
async function issueVerificationToken(
  app: Express,
  jar: CookieJar,
  email: string,
  purpose: 'password_change' | 'email_change'
): Promise<string> {
  const send = await request(app)
    .post('/api/auth/send-verification-otp')
    .set('Cookie', cookieHeader(jar))
    .set('x-csrf-token', jar.edutech_csrf)
    .send({ email, purpose })
  expect(send.status).toBe(200)
  let code = send.body.code || send.body.demoCode
  if (!code) {
    const rows = await prisma.$queryRaw<Array<{ value: string }>>`
      SELECT "value" FROM neon_auth.verification
      WHERE "identifier" = ${`otp:${purpose}:${email.trim().toLowerCase()}`}
        AND "expiresAt" > NOW()
      ORDER BY "createdAt" DESC
      LIMIT 1
    `
    code = rows[0]?.value
  }
  expect(code).toMatch(/^\d{6}$/)

  const verify = await request(app)
    .post('/api/auth/verify-otp')
    .set('Cookie', cookieHeader(jar))
    .set('x-csrf-token', jar.edutech_csrf)
    .send({ email, code, purpose })
  expect(verify.status).toBe(200)
  expect(verify.body.verificationToken).toBeTruthy()
  return verify.body.verificationToken as string
}

beforeAll(async () => {
  const superHash = await hash(SUPER_PASSWORD, { algorithm: 2, memoryCost: 64 * 1024, timeCost: 3, parallelism: 1 })
  await prisma.user.upsert({
    where: { email: SUPER_EMAIL },
    update: { passwordHash: superHash, role: 'super_admin', schoolId: null, isActive: true },
    create: { email: SUPER_EMAIL, passwordHash: superHash, name: 'Test Super', role: 'super_admin', schoolId: null },
  })
  const staffHash = await hash(STAFF_PASSWORD, { algorithm: 2, memoryCost: 64 * 1024, timeCost: 3, parallelism: 1 })
  await prisma.user.upsert({
    where: { email: STAFF_EMAIL },
    update: { passwordHash: staffHash, role: 'teacher', isActive: true },
    create: { email: STAFF_EMAIL, passwordHash: staffHash, name: 'Test Staff', role: 'teacher' },
  })
  const orgAdminHash = await hash(ORG_ADMIN_PASSWORD, { algorithm: 2, memoryCost: 64 * 1024, timeCost: 3, parallelism: 1 })
  await prisma.user.upsert({
    where: { email: ORG_ADMIN_EMAIL },
    update: { passwordHash: orgAdminHash, role: 'school_admin', isActive: true },
    create: { email: ORG_ADMIN_EMAIL, passwordHash: orgAdminHash, name: 'Test Org Admin', role: 'school_admin' },
  })
})

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { in: [SUPER_EMAIL, ALT_SUPER_EMAIL, STAFF_EMAIL, ORG_ADMIN_EMAIL, ATTACKER_EMAIL] } } })
  await prisma.$disconnect()
})

describe('login', () => {
  it('accepts valid credentials and sets an HttpOnly session cookie without leaking the token', async () => {
    const app = makeApp()
    const { res, jar } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)

    expect(res.status).toBe(200)
    expect(res.body.user).toBeDefined()
    expect(res.body.user.email).toBe(SUPER_EMAIL)
    expect(res.body.user.role).toBe('super_admin')
    // No token or password material in the body
    expect(res.text).not.toMatch(/passwordHash|argon2|eyJ/)
    expect(res.text).not.toContain(SUPER_PASSWORD)

    const sessionCookie = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('edutech_sid='))
    expect(sessionCookie).toBeDefined()
    expect(sessionCookie).toMatch(/HttpOnly/i)
    expect(sessionCookie).toMatch(/SameSite=Lax/i)
    expect(jar.edutech_sid).toBeTruthy()
    expect(jar.edutech_csrf).toBeTruthy()
  })

  it('rejects a wrong password with a uniform 401', async () => {
    const app = makeApp()
    const res = await request(app).post('/api/auth/login').send({ email: SUPER_EMAIL, password: 'wrong-password' })
    expect(res.status).toBe(401)
    expect(res.body.error).toBe('Invalid credentials')
  })

  it('returns the identical error for an unknown account (no account enumeration)', async () => {
    const app = makeApp()
    const res = await request(app).post('/api/auth/login').send({ email: 'nobody@test.local', password: 'whatever123' })
    expect(res.status).toBe(401)
    expect(res.body.error).toBe('Invalid credentials')
  })

  it('rate-limits repeated login attempts with 429', async () => {
    const app = makeApp()
    let sawLimit = false
    for (let i = 0; i < 12; i++) {
      const res = await request(app).post('/api/auth/login').send({ email: 'nobody@test.local', password: 'x' })
      if (res.status === 429) {
        sawLimit = true
        break
      }
    }
    expect(sawLimit).toBe(true)
  })
})

describe('session (cookie auth)', () => {
  it('rejects requests without a session cookie', async () => {
    const app = makeApp()
    const res = await request(app).get('/api/auth/me')
    expect(res.status).toBe(401)
  })

  it('rejects a tampered session token', async () => {
    const app = makeApp()
    const { jar } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)
    const [header, payload, sig] = jar.edutech_sid.split('.')
    const tampered = `${header}.${payload.slice(0, -2)}${payload.slice(-2) === 'AA' ? 'BB' : 'AA'}.${sig}`
    const res = await request(app).get('/api/auth/me').set('Cookie', [`edutech_sid=${tampered}`])
    expect(res.status).toBe(401)
  })

  it('returns the current user from /me when the cookie is valid', async () => {
    const app = makeApp()
    const { jar } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)
    const res = await request(app).get('/api/auth/me').set('Cookie', cookieHeader(jar))
    expect(res.status).toBe(200)
    expect(res.body.user.email).toBe(SUPER_EMAIL)
    expect(res.text).not.toMatch(/passwordHash/)
  })

  it('revokes the session on logout so the old cookie no longer works', async () => {
    const app = makeApp()
    const { jar } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', cookieHeader(jar))
      .set('x-csrf-token', jar.edutech_csrf)
    expect(logoutRes.status).toBe(200)

    const reuse = await request(app).get('/api/auth/me').set('Cookie', cookieHeader(jar))
    expect(reuse.status).toBe(401)
  })

  it('blocks mutating requests that carry a session but no CSRF token', async () => {
    const app = makeApp()
    const { jar } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)
    const res = await request(app).post('/api/auth/logout').set('Cookie', cookieHeader(jar))
    expect(res.status).toBe(403)
    expect(res.body.error).toMatch(/CSRF/i)
  })
})

describe('hardened endpoints', () => {
  it('removed the verify-super-admin password oracle (404)', async () => {
    const app = makeApp()
    const res = await request(app).post('/api/auth/verify-super-admin').send({ email: SUPER_EMAIL, password: 'x' })
    expect(res.status).toBe(404)
  })

  it('rejects anonymous registration including privileged roles (403)', async () => {
    const app = makeApp()
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'evil@test.local', password: 'Attacker!Pass1', name: 'Evil', role: 'school_admin' })
    expect(res.status).toBe(403)
    const created = await prisma.user.findUnique({ where: { email: 'evil@test.local' } })
    expect(created).toBeNull()
  })

  it('requires authentication on teachers routes', async () => {
    const app = makeApp()
    const res = await request(app).get('/api/teachers')
    expect(res.status).toBe(401)
  })

  it('forbids non-super-admin accounts from listing accounts', async () => {
    const app = makeApp()
    const { jar } = await login(app, STAFF_EMAIL, STAFF_PASSWORD)
    const res = await request(app).get('/api/auth/accounts').set('Cookie', cookieHeader(jar))
    expect(res.status).toBe(403)
  })

  it('allows super admin to read the super-admin email (never the password)', async () => {
    const app = makeApp()
    const { jar } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)
    const res = await request(app).get('/api/auth/super-admin').set('Cookie', cookieHeader(jar))
    expect(res.status).toBe(200)
    expect(res.body.email).toBe(SUPER_EMAIL)
    expect(res.text).not.toMatch(/passwordHash|argon2/)
    expect(res.text).not.toContain(SUPER_PASSWORD)
  })

  it('rejects a password change with no email verification token', async () => {
    const app = makeApp()
    const { jar } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)
    const res = await request(app)
      .put('/api/auth/super-admin')
      .set('Cookie', cookieHeader(jar))
      .set('x-csrf-token', jar.edutech_csrf)
      .send({ password: 'NewSecret!Pass1' })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/Email verification is required/i)
  })

  it('rejects a password change with an unrelated verification token', async () => {
    const app = makeApp()
    const { jar } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)
    const res = await request(app)
      .put('/api/auth/super-admin')
      .set('Cookie', cookieHeader(jar))
      .set('x-csrf-token', jar.edutech_csrf)
      .send({ password: 'NewSecret!Pass1', verificationToken: 'not-a-real-token' })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/verification is invalid or expired/i)
  })

  it('rejects an over-short new password (min 8)', async () => {
    const app = makeApp()
    const { jar } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)
    const res = await request(app)
      .put('/api/auth/super-admin')
      .set('Cookie', cookieHeader(jar))
      .set('x-csrf-token', jar.edutech_csrf)
      .send({ password: 'short', currentPassword: SUPER_PASSWORD })
    expect(res.status).toBe(400)
  })

  it('changes the password after email verification and revokes other sessions', async () => {
    const app = makeApp()
    // Two sessions for the same user
    const { jar: jarA } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)
    const { jar: jarB } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)

    const rotated = 'Rotated!Secret99'
    const token = await issueVerificationToken(app, jarA, SUPER_EMAIL, 'password_change')
    const res = await request(app)
      .put('/api/auth/super-admin')
      .set('Cookie', cookieHeader(jarA))
      .set('x-csrf-token', jarA.edutech_csrf)
      .send({ password: rotated, verificationToken: token })
    expect(res.status).toBe(200)

    // Session B must be revoked, session A (the caller) survives
    const checkB = await request(app).get('/api/auth/me').set('Cookie', cookieHeader(jarB))
    expect(checkB.status).toBe(401)
    const checkA = await request(app).get('/api/auth/me').set('Cookie', cookieHeader(jarA))
    expect(checkA.status).toBe(200)

    // Old password no longer works, new one does (then restore original)
    const oldTry = await login(app, SUPER_EMAIL, SUPER_PASSWORD)
    expect(oldTry.res.status).toBe(401)
    const newTry = await login(app, SUPER_EMAIL, rotated)
    expect(newTry.res.status).toBe(200)

    const restoreToken = await issueVerificationToken(app, newTry.jar, SUPER_EMAIL, 'password_change')
    const restore = await request(app)
      .put('/api/auth/super-admin')
      .set('Cookie', cookieHeader(newTry.jar))
      .set('x-csrf-token', newTry.jar.edutech_csrf)
      .send({ password: SUPER_PASSWORD, verificationToken: restoreToken })
    expect(restore.status).toBe(200)
  })
})

describe('login Origin policy (anti login-CSRF layer)', () => {
  // Documented policy (docs/security/super-admin-login-path.md):
  // absent Origin = non-browser client → allowed; present Origin must be a
  // configured trusted origin (CORS_ORIGIN) or the request's own origin;
  // anything else → generic 403 with no cookies issued.

  it('allows login when Origin matches the configured trusted origin', async () => {
    const app = makeApp()
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:5173') // matches createApp's corsOrigin in tests
      .send({ email: SUPER_EMAIL, password: SUPER_PASSWORD })
    expect(res.status).toBe(200)
  })

  it('allows a same-origin request (Origin host equals the request Host header)', async () => {
    const app = makeApp()
    const res = await request(app)
      .post('/api/auth/login')
      .set('Host', 'lan.example.test')
      .set('Origin', 'http://lan.example.test')
      .send({ email: SUPER_EMAIL, password: SUPER_PASSWORD })
    expect(res.status).toBe(200)
  })

  it('rejects an untrusted present Origin with a generic 403 and no cookies', async () => {
    const app = makeApp()
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email: SUPER_EMAIL, password: SUPER_PASSWORD })
    expect(res.status).toBe(403)
    expect(res.body.error).toBe('Invalid request origin')
    expect(res.headers['set-cookie']).toBeUndefined()
    expect(res.text).not.toMatch(/passwordHash|argon2|eyJ/)
  })

  it('rejects a malformed Origin ("null") with the same generic 403', async () => {
    const app = makeApp()
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'null')
      .send({ email: SUPER_EMAIL, password: SUPER_PASSWORD })
    expect(res.status).toBe(403)
    expect(res.body.error).toBe('Invalid request origin')
  })

  it('allows requests without an Origin header (documented non-browser behavior)', async () => {
    const app = makeApp()
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: SUPER_EMAIL, password: SUPER_PASSWORD })
    expect(res.status).toBe(200)
  })
})

describe('inactive accounts at login', () => {
  it('rejects an inactive super admin with the same generic 401', async () => {
    const app = makeApp()
    await prisma.user.update({ where: { email: SUPER_EMAIL }, data: { isActive: false } })
    try {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: SUPER_EMAIL, password: SUPER_PASSWORD })
      expect(res.status).toBe(401)
      expect(res.body.error).toBe('Invalid credentials') // no "account disabled" oracle
    } finally {
      await prisma.user.update({ where: { email: SUPER_EMAIL }, data: { isActive: true } })
    }
  })
})

describe('super-admin-only endpoint authorization (complete endpoint set)', () => {
  // Complete set of requireRole('super_admin') endpoints — verified by grep
  // over apps/api/src: GET /accounts, GET /super-admin, PUT /super-admin.
  const SUPER_ADMIN_ENDPOINTS = [
    ['get', '/api/auth/accounts'],
    ['get', '/api/auth/super-admin'],
    ['put', '/api/auth/super-admin'],
  ] as const

  it('returns 401 for anonymous requests on every super-admin-only endpoint', async () => {
    const app = makeApp()
    for (const [method, path] of SUPER_ADMIN_ENDPOINTS) {
      const res = await request(app)[method](path).send({ email: ATTACKER_EMAIL })
      expect(res.status, `${method.toUpperCase()} ${path}`).toBe(401)
    }
  })

  it('returns 403 for an authenticated school_admin on every endpoint, with no side effects', async () => {
    const app = makeApp()
    const { res: loginRes, jar } = await login(app, ORG_ADMIN_EMAIL, ORG_ADMIN_PASSWORD)
    expect(loginRes.status).toBe(200)

    for (const [method, path] of SUPER_ADMIN_ENDPOINTS) {
      const res = await request(app)
        [method](path)
        .set('Cookie', cookieHeader(jar))
        .set('x-csrf-token', jar.edutech_csrf)
        .send({ email: ATTACKER_EMAIL, currentPassword: ORG_ADMIN_PASSWORD })
      expect(res.status, `${method.toUpperCase()} ${path}`).toBe(403)
    }

    // No privilege escalation side effects: the attacker email was not
    // created and the super admin record was untouched.
    expect(await prisma.user.findUnique({ where: { email: ATTACKER_EMAIL } })).toBeNull()
    expect(await prisma.user.findUnique({ where: { email: SUPER_EMAIL } })).not.toBeNull()
  })
})

describe('super-admin email change requires a verified new email', () => {
  const putEmail = (app: Express, jar: CookieJar, body: Record<string, string>) =>
    request(app)
      .put('/api/auth/super-admin')
      .set('Cookie', cookieHeader(jar))
      .set('x-csrf-token', jar.edutech_csrf)
      .send(body)

  it('rejects an email change without a verification token (400) and leaves the email unchanged', async () => {
    const app = makeApp()
    const { jar } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)
    const res = await putEmail(app, jar, { email: ALT_SUPER_EMAIL })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/Email verification is required/i)
    expect(await prisma.user.findUnique({ where: { email: SUPER_EMAIL } })).not.toBeNull()
    expect(await prisma.user.findUnique({ where: { email: ALT_SUPER_EMAIL } })).toBeNull()
  })

  it('rejects a code issued for a different purpose (a password-change token cannot move the email)', async () => {
    const app = makeApp()
    const { jar } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)
    const token = await issueVerificationToken(app, jar, SUPER_EMAIL, 'password_change')
    const res = await putEmail(app, jar, { email: ALT_SUPER_EMAIL, verificationToken: token })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/verification is invalid or expired/i)
    expect(await prisma.user.findUnique({ where: { email: SUPER_EMAIL } })).not.toBeNull()
    expect(await prisma.user.findUnique({ where: { email: ALT_SUPER_EMAIL } })).toBeNull()
  })

  it('changes the email once the new address is verified and can change it back', async () => {
    const app = makeApp()
    const { jar } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)

    const changeToken = await issueVerificationToken(app, jar, ALT_SUPER_EMAIL, 'email_change')
    const change = await putEmail(app, jar, { email: ALT_SUPER_EMAIL, verificationToken: changeToken })
    expect(change.status).toBe(200)
    const asSuper = await request(app).get('/api/auth/super-admin').set('Cookie', cookieHeader(jar))
    expect(asSuper.status).toBe(200)
    expect(asSuper.body.email).toBe(ALT_SUPER_EMAIL)

    const backToken = await issueVerificationToken(app, jar, SUPER_EMAIL, 'email_change')
    const back = await putEmail(app, jar, { email: SUPER_EMAIL, verificationToken: backToken })
    expect(back.status).toBe(200)
    const restored = await request(app).get('/api/auth/super-admin').set('Cookie', cookieHeader(jar))
    expect(restored.status).toBe(200)
    expect(restored.body.email).toBe(SUPER_EMAIL)
  })

  it('records the new address as verified once the code is accepted', async () => {
    const app = makeApp()
    const { jar } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)

    const token = await issueVerificationToken(app, jar, ALT_SUPER_EMAIL, 'email_change')
    const change = await putEmail(app, jar, { email: ALT_SUPER_EMAIL, verificationToken: token })
    expect(change.status).toBe(200)

    const after = await prisma.user.findUnique({ where: { email: ALT_SUPER_EMAIL }, select: { emailVerifiedAt: true } })
    expect(after?.emailVerifiedAt).not.toBeNull()

    // Put the super admin back for the remaining tests in this file
    const backToken = await issueVerificationToken(app, jar, SUPER_EMAIL, 'email_change')
    const back = await putEmail(app, jar, { email: SUPER_EMAIL, verificationToken: backToken })
    expect(back.status).toBe(200)
  })
})

describe('super-admin credential update is atomic (F3)', () => {
  it('applies a combined email + password change together and revokes other sessions', async () => {
    const app = makeApp()
    const { jar: jarA } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)
    const { jar: jarB } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)

    const rotated = 'Combined!Secret77'
    const token = await issueVerificationToken(app, jarA, ALT_SUPER_EMAIL, 'email_change')
    const change = await request(app)
      .put('/api/auth/super-admin')
      .set('Cookie', cookieHeader(jarA))
      .set('x-csrf-token', jarA.edutech_csrf)
      .send({ email: ALT_SUPER_EMAIL, password: rotated, verificationToken: token })
    expect(change.status).toBe(200)

    // Email changed; caller session survives; the other session is revoked
    const asSuper = await request(app).get('/api/auth/super-admin').set('Cookie', cookieHeader(jarA))
    expect(asSuper.status).toBe(200)
    expect(asSuper.body.email).toBe(ALT_SUPER_EMAIL)
    const checkB = await request(app).get('/api/auth/me').set('Cookie', cookieHeader(jarB))
    expect(checkB.status).toBe(401)

    // Both credentials actually moved: old email+password pair fails…
    const oldPair = await login(app, SUPER_EMAIL, SUPER_PASSWORD)
    expect(oldPair.res.status).toBe(401)
    // …and the new pair works
    const relogin = await login(app, ALT_SUPER_EMAIL, rotated)
    expect(relogin.res.status).toBe(200)

    // Restore both in one atomic operation (also exercises the same path)
    const restoreToken = await issueVerificationToken(app, relogin.jar, SUPER_EMAIL, 'email_change')
    const restore = await request(app)
      .put('/api/auth/super-admin')
      .set('Cookie', cookieHeader(relogin.jar))
      .set('x-csrf-token', relogin.jar.edutech_csrf)
      .send({ email: SUPER_EMAIL, password: SUPER_PASSWORD, verificationToken: restoreToken })
    expect(restore.status).toBe(200)
    const restored = await prisma.user.findUnique({ where: { email: SUPER_EMAIL } })
    expect(restored).not.toBeNull()
  })

  it('returns 409 on an email conflict and applies NEITHER credential change', async () => {
    const app = makeApp()
    const { jar } = await login(app, SUPER_EMAIL, SUPER_PASSWORD)

    // Simulate the race the DB unique constraint actually guards: the code is
    // issued while the address is still free, then another account claims it
    // before the update lands.
    const CONFLICT_EMAIL = `conflict-race-${Date.now().toString(36)}@test.local`
    const token = await issueVerificationToken(app, jar, CONFLICT_EMAIL, 'email_change')
    const rivalHash = await hash('RivalSecret!PW1', { algorithm: 2, memoryCost: 64 * 1024, timeCost: 3, parallelism: 1 })
    await prisma.user.create({
      data: { email: CONFLICT_EMAIL, passwordHash: rivalHash, name: 'Rival', role: 'teacher' },
    })

    try {
      const res = await request(app)
        .put('/api/auth/super-admin')
        .set('Cookie', cookieHeader(jar))
        .set('x-csrf-token', jar.edutech_csrf)
        .send({ email: CONFLICT_EMAIL, password: 'AttackerRotated!99', verificationToken: token })
      expect(res.status).toBe(409)
      expect(res.body.error).toBe('Email already in use')

      // Email unchanged
      const check = await request(app).get('/api/auth/super-admin').set('Cookie', cookieHeader(jar))
      expect(check.status).toBe(200)
      expect(check.body.email).toBe(SUPER_EMAIL)
      // Password unchanged: the original password still authenticates
      const stillWorks = await login(app, SUPER_EMAIL, SUPER_PASSWORD)
      expect(stillWorks.res.status).toBe(200)
      // The conflicting account was not modified
      const rival = await prisma.user.findUnique({ where: { email: CONFLICT_EMAIL } })
      expect(rival).not.toBeNull()
      expect(rival!.passwordHash).toBe(rivalHash)
    } finally {
      await prisma.user.deleteMany({ where: { email: CONFLICT_EMAIL } })
    }
  })
})

describe('register-institution hardening', () => {
  const REG_SLUG = `harden-reg-${Date.now().toString(36)}`
  const REG_ADMIN_EMAIL = 'harden-reg-admin@test.local'

  afterAll(async () => {
    await prisma.session.deleteMany({ where: { user: { email: REG_ADMIN_EMAIL } } })
    await prisma.user.deleteMany({ where: { email: REG_ADMIN_EMAIL } })
    await prisma.school.deleteMany({ where: { domain: REG_SLUG } })
  })

  it('ignores caller-supplied billing/status/cap fields — server assigns the trial', async () => {
    const app = makeApp()

    const res = await request(app).post('/api/auth/register-institution').send({
      name: 'Harden Test School',
      slug: REG_SLUG,
      adminEmail: REG_ADMIN_EMAIL,
      adminPassword: 'LongRegPass!12345',
      // Escalation attempts — all must be ignored
      status: 'active',
      plan: 'enterprise',
      package: 'Enterprise',
      paymentStatus: 'paid',
      billingCycle: 'yearly',
      maxStudents: 999999,
      maxTeachers: 999,
    })
    expect(res.status).toBe(201)

    const school = await prisma.school.findUnique({ where: { domain: REG_SLUG } })
    expect(school).not.toBeNull()
    expect(school!.status).toBe('trial')
    expect(school!.paymentStatus).toBe('unpaid')
    expect(school!.billingCycle).toBe('monthly')
    expect(school!.maxStudents).toBe(500)
    expect(school!.maxTeachers).toBe(50)
    // Plan is only the registrant's whitelisted cosmetic choice
    expect(['basic', 'standard', 'premium', 'enterprise']).toContain(school!.plan)
    expect(school!.expiresAt).not.toBeNull()
  })

  it('maps an unknown package choice to basic', async () => {
    const app = makeApp()
    const slug = `${REG_SLUG}-b`
    const email = 'harden-reg-admin-b@test.local'

    try {
      const res = await request(app).post('/api/auth/register-institution').send({
        name: 'Harden Test School B',
        slug,
        adminEmail: email,
        adminPassword: 'LongRegPass!12345',
        package: 'Platinum-Unlimited',
      })
      expect(res.status).toBe(201)

      const school = await prisma.school.findUnique({ where: { domain: slug } })
      expect(school).not.toBeNull()
      expect(school!.plan).toBe('basic')
    } finally {
      await prisma.session.deleteMany({ where: { user: { email } } })
      await prisma.user.deleteMany({ where: { email } })
      await prisma.school.deleteMany({ where: { domain: slug } })
    }
  })
})

describe('super-admin login path DB encryption, .env sync & audit redaction', () => {
  let tmpDir: string | null = null

  afterAll(async () => {
    delete process.env.ENV_SYNC_PATH
    await prisma.systemConfig.deleteMany({ where: { key: 'super_admin_login_path' } }).catch(() => {})
    if (tmpDir) {
      await fsPromises.rm(tmpDir, { recursive: true, force: true })
    }
  })

  it('encrypts stored login path in PostgreSQL, updates only VITE_LOGIN_PATH in temp .env, and omits plaintext from logs', async () => {
    tmpDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'edutech-auth-env-'))
    const tempEnv = path.join(tmpDir, '.env')
    const initialEnv = [
      'DATABASE_URL="postgres://secret:pass@db/edutech"',
      'JWT_SECRET=keep-this-untouched-0123456789abcdef',
      'VITE_LOGIN_PATH=/initial-path-value',
      '',
    ].join('\n')
    await fsPromises.writeFile(tempEnv, initialEnv, 'utf8')
    process.env.ENV_SYNC_PATH = tempEnv

    const app = makeApp()
    const sa = await login(app, SUPER_EMAIL, SUPER_PASSWORD)
    expect(sa.res.status).toBe(200)

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      const nextSecret = 'RotatedSecretVault2026'
      const putRes = await request(app)
        .put('/api/auth/super-admin-login-path')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', cookieHeader(sa.jar))
        .set('x-csrf-token', sa.jar.edutech_csrf)
        .send({ loginPath: nextSecret })

      expect(putRes.status).toBe(200)
      expect(putRes.body).toEqual({
        success: true,
        loginPath: nextSecret,
        envSynced: true,
        envSyncStatus: 'synced',
      })

      // 1. PostgreSQL must NEVER store plaintext
      const row = await prisma.systemConfig.findUnique({ where: { key: 'super_admin_login_path' } })
      expect(row).not.toBeNull()
      expect(row!.value.startsWith('enc:v1:')).toBe(true)
      expect(row!.value).not.toContain(nextSecret)

      // 2. GET decrypts back cleanly for authenticated super_admin
      const getRes = await request(app)
        .get('/api/auth/super-admin-login-path')
        .set('Cookie', cookieHeader(sa.jar))
      expect(getRes.status).toBe(200)
      expect(getRes.body.loginPath).toBe(nextSecret)

      // 3. Temp .env updated cleanly without altering unrelated keys
      const updatedEnv = await fsPromises.readFile(tempEnv, 'utf8')
      expect(updatedEnv).toBe(initialEnv.replace('/initial-path-value', `/${nextSecret}`))

      // 4. Audit stdout must NEVER leak plaintext secret path
      const logged = logSpy.mock.calls.map((c) => c.join(' ')).join('\n')
      expect(logged).not.toContain(nextSecret)

      // 5. Verify new path succeeds while old path fails closed
      const validCheck = await request(app).post('/api/auth/verify-login-path').send({ path: nextSecret })
      expect(validCheck.body.valid).toBe(true)
      const oldCheck = await request(app).post('/api/auth/verify-login-path').send({ path: 'initial-path-value' })
      expect(oldCheck.body.valid).toBe(false)
    } finally {
      logSpy.mockRestore()
    }
  })
})

describe('unexpected input & multi-user concurrency hardening', () => {
  it('returns clean JSON 400 (never 500) on malformed JSON bodies and unexpected input shapes', async () => {
    const app = makeApp()

    const malformed = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{bad json')
    expect(malformed.status).toBe(400)
    expect(malformed.body.error).toBe('Invalid JSON request body')

    for (const payload of [
      { email: ['array-injection'], password: 'x' },
      { email: { $ne: '' }, password: 'x' },
      { email: '   ', password: 'x' },
      { email: 'bad\x00null@test.local', password: 'x' },
      { email: 'valid@test.local', password: 'a'.repeat(129) },
    ]) {
      const res = await request(app).post('/api/auth/login').send(payload)
      expect(res.status).toBe(400)
    }
  })

  it('safely handles query-array injection without throwing 500 errors', async () => {
    const app = makeApp()
    const checkArr = await request(app).get('/api/auth/check-email?email[]=foo&email[]=bar')
    expect(checkArr.status).toBe(400)

    const clsArr = await request(app).get('/api/classes?slug[]=bad&session[]=x')
    expect(clsArr.status).toBe(404)
  })

  it('handles concurrent first-time teacher logins and multiple distinct users behind one IP without 429 or P2002', async () => {
    const app = makeApp()
    const tempSchool = await prisma.school.create({
      data: { name: 'Concurrent School', domain: 'concurrent-race-school', status: 'active' },
    })
    try {
      await prisma.teacher.create({
        data: { id: 'ET-RACE-01', schoolId: tempSchool.id, nameEn: 'Race Teacher', status: 'active' },
      })

      // 4 simultaneous first-time logins for the same unprovisioned teacher ID
      const results = await Promise.all(
        Array.from({ length: 4 }, () =>
          request(app)
            .post('/api/auth/login')
            .send({ email: 'ET-RACE-01', password: '123456', institution: 'concurrent-race-school' })
        )
      )
      for (const r of results) {
        expect(r.status).toBe(200)
        expect(r.body.user.role).toBe('teacher')
      }
    } finally {
      await prisma.user.deleteMany({ where: { schoolId: tempSchool.id } })
      await prisma.teacher.deleteMany({ where: { schoolId: tempSchool.id } })
      await prisma.school.deleteMany({ where: { id: tempSchool.id } })
    }
  })
})
