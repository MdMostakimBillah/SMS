import { Router, rateLimit, type AppRequest as Request, type AppResponse as Response } from "../webRouter"
import type { PrismaClient, User } from '@prisma/client'
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { hashPassword, verifyPassword } from "../lib/password"
import { z } from 'zod'
import {
  requireAuth,
  optionalAuth,
  invalidateSessionCache,
  type AuthenticatedRequest,
  SESSION_COOKIE,
  CSRF_COOKIE,
  buildCookieOptions,
  SESSION_MAX_AGE_SECONDS,
} from '../middleware/auth'
import { requireRole } from '../middleware/rbac'
import { requireTrustedOrigin } from '../middleware/origin'
import { blockAutomatedBots, verifyTurnstileIfConfigured } from '../middleware/botProtection'
import { audit, getAuditHistory } from '../audit'
import type { MediaStorage } from '../storage'
import { uploadBase64Media } from '../lib/media-helper'
import { authPoolProxy as authPool, isCloudflareWorkerRuntime, scheduleBackgroundTask } from '../lib/dbContext'
import {
  fastCheckEmailAvailable,
  fastCreateSession,
  fastEnrichSchoolAuthSummary,
  fastFindLoginUser,
  fastFindUserWithSchoolByWhere,
  fastGetSystemConfigValue,
  fastPruneExpiredSessions,
  fastUpdateUserPasswordHash,
  isRuntimePrismaProxy,
} from '../lib/fastAuthQueries'

const BETTER_AUTH_SESSION_COOKIES = [
  'better-auth.session_token',
  '__Secure-better-auth.session_token',
] as const
import {
  clearSuperAdminLockout,
  deleteNeonVerification,
  getNeonVerification,
  getSuperAdminLockout,
  issueBetterAuthSession,
  recordSuperAdminFailure,
  revokeUserNeonAuthSessions,
  syncSchoolToNeonAuth,
  syncUserToNeonAuth,
  upsertNeonVerification,
} from '../lib/neonAuthSync'
import { sendOtpEmailDetailed, sendSecurityNotificationEmail } from '../lib/mailer'
import { timingSafeStringEqual } from '../lib/secretCrypto'
import { RESERVED_LOGIN_PATHS, sealLoginPath, unsealLoginPath } from '../lib/loginPathCrypto'
import { EnvIntegrityError, readEnvLoginPath, syncLoginPathToEnv } from '../lib/envLoginPathSync'
import {
  buildEmployeeAuthEmail,
  ensureEmployeeAuthUser,
  findLoginUserWithEmployeeFallback,
  resolveEmployeeMetaForUser,
  type EmployeeUserMeta,
} from '../lib/employeeAuth'
import { SCHOOL_AUTH_SELECT, asCleanString, doesUserBelongToInstitution } from '../lib/resolveSchool'
import { ensureSuperAdmin, isDatabaseConnectivityError } from '../lib/ensureSuperAdmin'

const NO_CONTROL_CHARS = /^[^\x00-\x1f\x7f]+$/
const NO_NULL_BYTE = /^[^\x00]+$/

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email or ID is required').max(254).regex(NO_CONTROL_CHARS, 'Invalid characters in email or ID'),
  password: z.string().min(1, 'Password is required').max(128).regex(NO_NULL_BYTE, 'Invalid password input'),
  securityPin: z.string().max(32).optional(),
  verificationToken: z.string().max(2048).optional(),
  institution: z.string().max(150).optional(),
})

const registerInstitutionSchema = z.object({
  name: z.string().min(1, 'Institution name is required').max(200),
  nameBn: z.string().max(200).optional().nullable(),
  brandName: z.string().max(200).optional().nullable(),
  brandColor: z.string().max(30).optional().nullable(),
  banner: z.string().optional().or(z.literal('')).nullable(),
  bannerPosition: z.string().optional().or(z.literal('')).nullable(),
  motto: z.string().max(300).optional().or(z.literal('')).nullable(),
  mottoBn: z.string().max(300).optional().or(z.literal('')).nullable(),
  eiin: z.string().max(50).optional().or(z.literal('')).nullable(),
  website: z.string().max(200).optional().or(z.literal('')).nullable(),
  addressBn: z.string().max(500).optional().or(z.literal('')).nullable(),
  subdomain: z
    .string()
    .min(2, 'Subdomain is required')
    .max(100)
    .regex(/^[a-z0-9-]+$/, 'Subdomain must contain only lowercase alphanumeric characters and hyphens')
    .optional(),
  slug: z
    .string()
    .min(2, 'Slug is required')
    .max(100)
    .regex(/^[a-z0-9-]+$/, 'Slug must contain only lowercase alphanumeric characters and hyphens')
    .optional(),
  email: z.string().email('Invalid email address').max(254).optional().or(z.literal('')).nullable(),
  phone: z.string().max(50).optional().or(z.literal('')).nullable(),
  address: z.string().max(500).optional().or(z.literal('')).nullable(),
  logo: z.string().optional().or(z.literal('')).nullable(),
  adminEmail: z.string().email('Invalid admin email').max(254),
  adminPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
  verificationToken: z.string().max(2048).optional(),
  // Package is the registrant's plan *choice* only — it is whitelisted below
  // and never grants status/billing/caps. The monetization fields (status,
  // plan enforcement, paymentStatus, billingCycle, maxStudents, maxTeachers)
  // are intentionally NOT accepted from anonymous callers; they are assigned
  // by the server and managed afterwards by a super_admin.
  package: z.string().max(50).optional().nullable(),
  sessions: z.union([z.array(z.string()), z.string()]).optional().nullable(),
  breaks: z.union([z.array(z.any()), z.string()]).optional().nullable(),
  storageMode: z.string().max(50).optional().nullable(),
  serverUrl: z.string().max(200).optional().nullable(),
  folderName: z.string().max(100).optional().nullable(),
  startTime: z.string().max(20).optional().nullable(),
  endTime: z.string().max(20).optional().nullable(),
})

const superAdminUpdateSchema = z.object({
  email: z.string().email().max(254).optional(),
  password: z.string().min(8).max(128).optional(),
  // Accepted for backward compatibility with older clients but deliberately
  // ignored for authorization — re-auth is the emailed OTP only.
  currentPassword: z.string().min(1).max(128).optional(),
  emailVerified: z.boolean().optional(),
  verificationToken: z.string().max(2048).optional(),
})

const updateCredentialsSchema = z.object({
  email: z.string().email().max(254).optional(),
  password: z.string().min(6).max(128).optional(),
  // Accepted for backward compatibility with older clients but deliberately
  // ignored for authorization — re-auth is the emailed OTP only.
  currentPassword: z.string().min(1).max(128).optional(),
  emailVerified: z.boolean().optional(),
  verificationToken: z.string().max(2048).optional(),
})

const resetPasswordSchema = z.object({
  email: z.string().email().max(254),
  newPassword: z.string().min(8).max(128),
  code: z.string().min(4).max(12).optional(),
  verificationToken: z.string().max(2048).optional(),
  emailVerified: z.boolean().optional(),
})

const verificationPurposeSchema = z.enum(['registration', 'email_change', 'password_change'])

const sendVerificationOtpSchema = z.object({
  email: z.string().email().max(254),
  purpose: verificationPurposeSchema,
})

const verifyOtpSchema = z.object({
  email: z.string().email().max(254),
  code: z.string().min(4).max(12),
  purpose: z.enum(['registration', 'email_change', 'password_change', 'reset']),
})

const emailLoginSchema = z.object({
  email: z.string().email().max(254),
  code: z.string().min(4).max(12),
  verified: z.boolean().optional(),
  institution: z.string().max(100).optional(),
})

interface LoginOtpEntry {
  code: string
  challengeId?: string
  expiresAt: number
  attempts: number
}
const loginOtpStore = new Map<string, LoginOtpEntry>()

const verifyLoginPathSchema = z.object({
  path: z.string().min(1).max(128),
})

const updateLoginPathSchema = z.object({
  loginPath: z
    .string()
    .min(4, 'Path must be at least 4 characters')
    .max(100, 'Path cannot exceed 100 characters')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Only letters, numbers, hyphens, and underscores are allowed'),
})

function getFallbackLoginPath(): string {
  const envVal = (process.env.VITE_LOGIN_PATH || process.env.SUPER_ADMIN_LOGIN_PATH || '9nw7G8o0P6DSl064W159').trim()
  return envVal.replace(/^\/+|\/+$/g, '') || '9nw7G8o0P6DSl064W159'
}

async function resolveLiveFallbackLoginPath(): Promise<string> {
  const fromEnvFile = await readEnvLoginPath()
  if (fromEnvFile) {
    process.env.VITE_LOGIN_PATH = `/${fromEnvFile}`
    return fromEnvFile
  }
  return getFallbackLoginPath()
}

async function getActiveSuperAdminLoginPath(prisma: PrismaClient, jwtSecret: string): Promise<string> {
  try {
    const rawValue = isRuntimePrismaProxy(prisma)
      ? await fastGetSystemConfigValue('super_admin_login_path')
      : (await prisma.systemConfig.findUnique({ where: { key: 'super_admin_login_path' } }))?.value
    if (rawValue) {
      const unsealed = unsealLoginPath(rawValue, jwtSecret)
      if (unsealed.path) {
        if (unsealed.needsMigration) {
          // Immediately seal legacy plaintext DB row so nothing remains unencrypted at rest.
          try {
            const sealed = sealLoginPath(unsealed.path, jwtSecret)
            await prisma.systemConfig.update({
              where: { key: 'super_admin_login_path' },
              data: { value: sealed },
            })
          } catch {
            /* best-effort auto-migration */
          }
        }
        return unsealed.path
      }
    }
  } catch (err) {
    console.warn('[auth] Failed to read super_admin_login_path from system_config:', err instanceof Error ? err.message : 'unknown')
  }
  return resolveLiveFallbackLoginPath()
}

// Static precomputed PBKDF2 hash (random unused password) used for constant-time
// dummy verification. Avoids caching cross-request Promises in Cloudflare Workers
// and saves 100,000 PBKDF2 iterations on cold starts.
const DUMMY_PASSWORD_HASH =
  '$pbkdf2-sha256$i=100000$cOSpAjoPWbFsXaypoS9Euw$qqE3Fmg0NTUmFdeFJNL0af8zjtcejhRig3Ne7AmHbBs'

function getDummyPasswordHash(): string {
  return DUMMY_PASSWORD_HASH
}

/** Plan choices an anonymous registrant may pick; anything else → 'basic'. */
const ALLOWED_PLAN_CHOICES = new Set(['basic', 'standard', 'premium', 'enterprise'])

/** Whitelists the registrant's cosmetic package choice (display only — never a billing decision). */
function normalizePlanChoice(raw: string | null | undefined): string {
  const value = (raw || '').trim().toLowerCase()
  return ALLOWED_PLAN_CHOICES.has(value) ? value : 'basic'
}

export interface PublicUser {
  id: string
  email: string
  name: string | null
  role: string
  schoolId: string | null
  schoolName: string | null
  schoolDomain?: string | null
  schoolStatus?: string | null
  schoolPlan?: string | null
  schoolExpiresAt?: Date | null
  staffId?: string | null
  avatar: string | null
  theme?: 'light' | 'dark' | 'system' | null
  themeUpdatedAt?: number
  school?: any
}

function normalizeUserTheme(raw: unknown): 'light' | 'dark' | 'system' | null {
  return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : null
}

async function enrichSchoolAuthSummary(prisma: PrismaClient, school: any) {
  if (!school?.id) return
  if (isRuntimePrismaProxy(prisma)) {
    await fastEnrichSchoolAuthSummary(school)
    return
  }
  const queryFn = (prisma as unknown as { $queryRawUnsafe?: (sql: string, ...args: unknown[]) => Promise<unknown> }).$queryRawUnsafe
  const [usage, sessionRows] = await Promise.all([
    prisma.mediaObject?.aggregate({
      where: { schoolId: school.id, deletedAt: null },
      _sum: { sizeBytes: true },
      _count: { id: true },
    }).catch(() => null),
    typeof queryFn === 'function'
      ? (queryFn
          .call(prisma, 'SELECT "classes_data"::jsonb->>\'currentSession\' AS "currentSession" FROM "schools" WHERE id = $1', school.id)
          .catch(() => null) as Promise<Array<{ currentSession?: string | null }> | null>)
      : Promise.resolve(null),
  ])
  school.storageBytes = usage?._sum?.sizeBytes || 0
  school.mediaCount = usage?._count?.id || 0
  const cs = sessionRows?.[0]?.currentSession
  if (typeof cs === 'string' && cs.trim()) {
    school.currentSession = cs.trim()
  }
}

function toPublicUser(user: User & { school?: any }, employeeMeta?: EmployeeUserMeta | string): PublicUser {
  const meta: EmployeeUserMeta | undefined =
    typeof employeeMeta === 'string'
      ? { staffId: employeeMeta, photo: null, nameEn: null, nameBn: null }
      : employeeMeta
  const rawTheme = (user as User & { theme?: string | null; themeUpdatedAt?: number | null }).theme
  const rawThemeUpdatedAt = (user as User & { themeUpdatedAt?: number | null }).themeUpdatedAt
  return {
    id: user.id,
    email: user.email,
    name: meta?.nameEn || user.name,
    role: user.role,
    schoolId: user.schoolId,
    schoolName: user.school?.name ?? null,
    schoolDomain: user.school?.domain ?? null,
    schoolStatus: user.school?.status ?? null,
    schoolPlan: user.school?.plan ?? null,
    schoolExpiresAt: user.school?.expiresAt ?? null,
    ...(meta?.staffId ? { staffId: meta.staffId } : {}),
    avatar: user.avatar || meta?.photo || null,
    theme: normalizeUserTheme(rawTheme),
    themeUpdatedAt: Number(rawThemeUpdatedAt || 0),
    school: user.school ?? null,
  }
}

function isCookieSecure(): boolean {
  // Fail closed: session cookies are Secure by default so they can never be
  // sent over plain HTTP, even when NODE_ENV isn't set to 'production'.
  // Plain-HTTP deployments (local dev, HTTP-only self-host) must explicitly
  // opt out with COOKIE_SECURE=false — see .env.example.
  return process.env.COOKIE_SECURE !== 'false'
}

/** Database-level email uniqueness is authoritative under concurrency (P2002). */
function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: unknown }).code === 'P2002'
}

export function authRouter(prisma: PrismaClient, jwtSecret: string, corsOrigin: string, storage?: MediaStorage | null) {
  const router = Router()

  // Keyed per (client IP + account identifier) so 10/min protects individual accounts from
  // brute-force without locking out an entire school/campus behind one shared NAT IP at 10 AM.
  const loginLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 10,
    keyGenerator: (req) => {
      const id = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
      return `${req.ip || 'unknown'}:${id || 'anon'}`
    },
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many login attempts, please try again later' },
  })

  // Secondary high-ceiling per-IP guard to block credential-stuffing storms against random emails
  const loginIpBurstLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: Number(process.env.RATE_LIMIT_LOGIN_IP_PER_MIN || 300),
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many login requests from this network, please try again shortly' },
  })

  const SESSION_CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000
  let lastSessionCleanupAt = 0

  async function issueSession(res: Response, user: User): Promise<void> {
    const jti = randomUUID()
    const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000)
    if (isRuntimePrismaProxy(prisma)) {
      await fastCreateSession(jti, user.id, expiresAt)
    } else {
      await prisma.session.create({ data: { id: jti, userId: user.id, expiresAt } })
    }

    // Piggyback expired-session cleanup onto real login traffic (max once per 6h) so idle DB stays asleep
    const now = Date.now()
    if (now - lastSessionCleanupAt >= SESSION_CLEANUP_INTERVAL_MS) {
      lastSessionCleanupAt = now
      if (isRuntimePrismaProxy(prisma)) {
        await fastPruneExpiredSessions().catch(() => {})
      } else if (typeof prisma.session?.deleteMany === 'function') {
        await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => {})
      }
    }

    const token = jwt.sign(
      { jti, userId: user.id, schoolId: user.schoolId, role: user.role },
      jwtSecret,
      { expiresIn: SESSION_MAX_AGE_SECONDS }
    )

    const secure = isCookieSecure()
    res.cookie(SESSION_COOKIE, token, buildCookieOptions(true, secure))
    res.cookie(CSRF_COOKIE, randomBytes(32).toString('hex'), buildCookieOptions(false, secure))
  }

  const verifyPathLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 30, // 30 attempts per minute per IP
    standardHeaders: true,
    legacyHeaders: false,
    message: { valid: false, error: 'Too many requests' },
  })

  const loginPathMutationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.VITEST === 'true',
    message: { error: 'Too many login path updates, please try again later' },
  })

  type OtpVerificationPurpose = 'registration' | 'email_change' | 'password_change' | 'reset'

  async function isEmailAvailableForRegistration(email: string): Promise<{ available: boolean; error?: string }> {
    if (isRuntimePrismaProxy(prisma)) {
      return fastCheckEmailAvailable(email)
    }
    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true, role: true, schoolId: true },
    })
    if (!existingUser) return { available: true }
    if (existingUser.role === 'super_admin') {
      return { available: false, error: 'This email is reserved for system administration' }
    }
    if (existingUser.schoolId) {
      const activeSchool = await prisma.school.findUnique({
        where: { id: existingUser.schoolId },
        select: { id: true },
      })
      if (activeSchool) {
        return { available: false, error: 'Admin email is already registered to an institution' }
      }
    }
    return { available: true }
  }

  async function verifyOtpChallenge(
    storeKey: string,
    cleanCode: string
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    const memEntry = loginOtpStore.get(storeKey)
    if (memEntry) {
      if (memEntry.expiresAt < Date.now()) {
        loginOtpStore.delete(storeKey)
        await deleteNeonVerification(storeKey).catch(() => {})
        return { ok: false, error: 'Verification code expired' }
      }
      if (!timingSafeStringEqual(memEntry.code.trim().toUpperCase(), cleanCode)) {
        memEntry.attempts++
        if (memEntry.attempts >= 5) {
          loginOtpStore.delete(storeKey)
          await deleteNeonVerification(storeKey).catch(() => {})
          return { ok: false, error: 'Too many invalid attempts. Please request a new code.' }
        }
        return { ok: false, error: 'Invalid verification code' }
      }
      return { ok: true }
    }

    const neonVal = await getNeonVerification(storeKey).catch(() => null)
    if (neonVal && timingSafeStringEqual(neonVal.trim().toUpperCase(), cleanCode)) {
      return { ok: true }
    }
    if (neonVal) {
      loginOtpStore.set(storeKey, {
        code: neonVal.trim().toUpperCase(),
        expiresAt: Date.now() + 10 * 60 * 1000,
        attempts: 1,
      })
    }
    return { ok: false, error: 'Invalid or expired verification code' }
  }

  async function issueVerifiedEmailToken(
    email: string,
    purpose: OtpVerificationPurpose,
    userId?: string
  ): Promise<string> {
    const jti = randomUUID()
    const verifiedKey = `verified:${purpose}:${email}`
    loginOtpStore.set(verifiedKey, {
      code: jti,
      expiresAt: Date.now() + 15 * 60 * 1000,
      attempts: 0,
    })
    await upsertNeonVerification(verifiedKey, jti, 15).catch((err) => {
      console.warn('[auth] neon_auth.verification verified token sync failed:', err)
    })
    return jwt.sign(
      {
        type: 'neon_email_verified',
        purpose,
        email,
        jti,
        ...(userId ? { userId } : {}),
      },
      jwtSecret,
      { expiresIn: 900 }
    )
  }

  async function verifyAndConsumeEmailToken(
    token: string,
    expectedEmail: string,
    expectedPurpose: OtpVerificationPurpose,
    expectedUserId?: string
  ): Promise<boolean> {
    try {
      const decoded = jwt.verify(token, jwtSecret) as {
        type?: string
        purpose?: string
        email?: string
        jti?: string
        userId?: string
      }
      if (
        decoded.type !== 'neon_email_verified' ||
        decoded.purpose !== expectedPurpose ||
        decoded.email !== expectedEmail ||
        !decoded.jti
      ) {
        return false
      }
      if (expectedUserId && decoded.userId && decoded.userId !== expectedUserId) {
        return false
      }

      const verifiedKey = `verified:${expectedPurpose}:${expectedEmail}`
      const memEntry = loginOtpStore.get(verifiedKey)
      let storedJti: string | null = memEntry && memEntry.expiresAt > Date.now() ? memEntry.code : null
      if (!storedJti) {
        storedJti = await getNeonVerification(verifiedKey).catch(() => null)
      }
      if (!storedJti || !timingSafeStringEqual(storedJti, decoded.jti)) {
        return false
      }
      loginOtpStore.delete(verifiedKey)
      await deleteNeonVerification(verifiedKey).catch(() => {})
      return true
    } catch {
      return false
    }
  }

  /**
   * Re-authorize a credential change (password and/or email).
   *
   * A 6-digit OTP is mandatory for both: it is emailed to the affected
   * address (the current one for a password change, the new one for an email
   * change) and the resulting single-use verificationToken is consumed here.
   * The caller's password is deliberately NOT accepted as a substitute —
   * otherwise a stolen session could silently rotate credentials with no mail
   * ever reaching the account owner.
   */
  async function verifyCredentialReauth(opts: {
    user: User
    verificationToken?: string
    wantsEmail: boolean
    targetEmail: string | null
    wantsPassword: boolean
  }): Promise<{ ok: true } | { ok: false; status: number; error: string; reason?: string }> {
    const expectedPurpose: OtpVerificationPurpose = opts.wantsEmail ? 'email_change' : 'password_change'
    const expectedEmail = (opts.wantsEmail && opts.targetEmail ? opts.targetEmail : opts.user.email).trim().toLowerCase()

    if (!opts.verificationToken) {
      return {
        ok: false,
        status: 400,
        error: `Email verification is required. We sent a 6-digit code to ${expectedEmail}.`,
        reason: 'verification_required',
      }
    }

    const validToken = await verifyAndConsumeEmailToken(
      opts.verificationToken,
      expectedEmail,
      expectedPurpose,
      opts.user.id
    )
    if (!validToken) {
      return {
        ok: false,
        status: 400,
        error: 'Email verification is invalid or expired. Please verify again.',
        reason: 'invalid_verification_token',
      }
    }
    return { ok: true }
  }

  /**
   * Verify super-admin secret login path candidate dynamically against encrypted database record or fallback .env.
   * Fail-closed & timing-safe: returns { valid: boolean }, never leaks the actual secret.
   */
  router.post('/verify-login-path', verifyPathLimiter, async (req: Request, res: Response) => {
    try {
      const parsed = verifyLoginPathSchema.safeParse(req.body)
      if (!parsed.success) {
        return res.json({ valid: false })
      }
      const candidate = parsed.data.path.trim().replace(/^\/+|\/+$/g, '')
      if (!candidate) {
        return res.json({ valid: false })
      }

      const activePath = await getActiveSuperAdminLoginPath(prisma, jwtSecret)
      const valid = timingSafeStringEqual(candidate, activePath)
      res.json({ valid })
    } catch (err) {
      if (isDatabaseConnectivityError(err)) {
        console.error('[auth] verify-login-path database unavailable:', err instanceof Error ? err.message : 'unknown')
        return res.status(503).json({
          valid: false,
          error: 'Database is temporarily unavailable or waking up. Please try again shortly.',
          code: 'DATABASE_UNAVAILABLE',
        })
      }
      console.error('[auth] verify-login-path error:', err instanceof Error ? err.message : 'unknown')
      res.status(500).json({ valid: false, error: 'Internal server error' })
    }
  })

  const botCheck = blockAutomatedBots()
  const turnstileCheck = verifyTurnstileIfConfigured()

  /** Login — server-authoritative. Never reveals whether the account exists. */
  router.post('/login', botCheck, requireTrustedOrigin(corsOrigin), loginIpBurstLimiter, loginLimiter, turnstileCheck, async (req: Request, res: Response) => {
    try {
      const parsed = loginSchema.safeParse(req.body)
      if (!parsed.success) {
        return res.status(400).json({ error: 'Validation failed', details: parsed.error.issues })
      }
      const email = parsed.data.email.trim().toLowerCase()
      const requestedInstitution = asCleanString(parsed.data.institution)

      let user = isRuntimePrismaProxy(prisma)
        ? ((await fastFindLoginUser(parsed.data.email, requestedInstitution)) ??
          (await findLoginUserWithEmployeeFallback(prisma, parsed.data.email, requestedInstitution)))
        : await findLoginUserWithEmployeeFallback(prisma, parsed.data.email, requestedInstitution)

      // Lazy Super Admin recovery: if startup ran while Neon was sleeping/reset and zero
      // super_admin users exist yet, bootstrap from env before password verification.
      const envSuperAdminEmail = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase()
      const envSuperAdminPass = (process.env.SUPER_ADMIN_PASSWORD || '').trim()
      if (
        !user &&
        !requestedInstitution &&
        envSuperAdminEmail &&
        email === envSuperAdminEmail &&
        envSuperAdminPass.length >= 12 &&
        typeof prisma.user?.create === 'function'
      ) {
        const bootstrapped = await ensureSuperAdmin(prisma)
        if (bootstrapped) {
          user = await findLoginUserWithEmployeeFallback(prisma, parsed.data.email, requestedInstitution)
        }
      }

      // Pure-JS Argon2 (m=65536, t=3) takes 4–8s CPU + 64 MiB RAM and triggers Error 1102 (500)
      // on Cloudflare Workers Free (10ms CPU limit). Fail cleanly unless Paid Workers opt in.
      if (
        user &&
        user.passwordHash.startsWith('$argon2') &&
        isCloudflareWorkerRuntime() &&
        process.env.ALLOW_CF_ARGON2_JS !== 'true'
      ) {
        return res.status(503).json({
          error:
            'This account uses a legacy password format that exceeds Cloudflare Free CPU limits. Please reset your password via "Forgot Password" or migrate legacy hashes to PBKDF2.',
          code: 'LEGACY_PASSWORD_MIGRATION_REQUIRED',
        })
      }

      // Always run a verification to avoid a timing side channel on account existence
      const passwordValid = await verifyPassword(user?.passwordHash ?? getDummyPasswordHash(), parsed.data.password)
      const institutionAllowed = doesUserBelongToInstitution(user, requestedInstitution)

      if (!user || !user.isActive || !passwordValid || !institutionAllowed) {
        return res.status(401).json({ error: 'Invalid credentials' })
      }

      // Transparently upgrade legacy $argon2 hashes to native WebCrypto PBKDF2 so
      // future logins execute in <5ms on Cloudflare Workers without CPU-heavy JS KDFs.
      if (user.passwordHash.startsWith('$argon2')) {
        try {
          const upgradedHash = await hashPassword(parsed.data.password)
          if (isRuntimePrismaProxy(prisma)) {
            await fastUpdateUserPasswordHash(user.id, upgradedHash)
          } else {
            await prisma.user.update({
              where: { id: user.id },
              data: { passwordHash: upgradedHash },
            })
          }
          user.passwordHash = upgradedHash
          await syncUserToNeonAuth(user)
        } catch {
          /* non-fatal upgrade */
        }
      }

      // If user is super_admin, verify email matches SUPER_ADMIN_EMAIL from .env if configured
      if (user.role === 'super_admin' && envSuperAdminEmail && user.email.toLowerCase() !== envSuperAdminEmail) {
        return res.status(401).json({ error: 'Invalid credentials' })
      }

      // Step-up security verification for Super Admin role (every login requires verification code via Neon Authentication / Better Auth)
      if (user.role === 'super_admin') {
        const lockStatus = await getSuperAdminLockout(prisma, email)
        if (lockStatus.locked) {
          audit({
            action: 'auth.super_admin.lockout',
            actorId: user.id,
            actorRole: 'super_admin',
            outcome: 'failure',
            detail: { reason: 'locked_out', remainingSec: lockStatus.remainingSec },
          })
          return res.status(429).json({
            error: `Super Administrator access locked due to failed security verification attempts. Try again in ${Math.ceil(lockStatus.remainingSec / 60)} minutes.`,
            code: 'SUPER_ADMIN_LOCKED',
          })
        }

        // If no securityPin was submitted, generate a challenge-bound verification code in Neon Auth and return challenge
        if (!parsed.data.securityPin) {
          const verificationCode = Math.floor(100000 + Math.random() * 900000).toString()
          const challengeId = randomUUID()
          const saIdentifier = `super_admin_verify:${email}`

          // Store in Better Auth / Neon Auth verification table (strictly scoped to super_admin_verify:<email>)
          try {
            await upsertNeonVerification(saIdentifier, `${challengeId}:${verificationCode}`, 10)
          } catch (neonErr) {
            console.warn('[auth] neon_auth.verification insert fallback:', neonErr instanceof Error ? neonErr.message : neonErr)
          }

          // Memory store fallback (only used if neon_auth table is absent in unit-test mocks)
          loginOtpStore.set(saIdentifier, {
            code: verificationCode,
            challengeId,
            expiresAt: Date.now() + 10 * 60 * 1000,
            attempts: 0,
          })

          const verificationToken = jwt.sign(
            {
              userId: user.id,
              email: user.email,
              role: 'super_admin',
              type: 'sa_verify',
              challengeId,
            },
            jwtSecret,
            { expiresIn: 600 } // 10 minutes
          )

          const mailResult = await sendOtpEmailDetailed(user.email, verificationCode, 'login')
          const emailSent = mailResult.sent
          const isVitest = process.env.VITEST === 'true'
          const exposeDevOtp = isVitest && !emailSent

          // Never leave an un-emailed OTP active outside tests; caller must succeed via Resend once mail is reachable.
          if (!emailSent && !isVitest) {
            loginOtpStore.delete(saIdentifier)
            await deleteNeonVerification(saIdentifier).catch(() => {})
          }

          audit({
            action: 'auth.super_admin.challenge',
            actorId: user.id,
            actorRole: 'super_admin',
            outcome: 'success',
            detail: {
              step: 'challenge_issued',
              provider: 'neon_auth_better_auth',
              emailSent,
              ...(mailResult.error ? { emailError: mailResult.error } : {}),
            },
          })

          return res.status(200).json({
            requiresVerification: true,
            verificationToken,
            emailSent,
            ...(!emailSent && mailResult.error ? { emailError: mailResult.error } : {}),
            ...(exposeDevOtp ? { verificationCode, code: verificationCode } : {}),
            message: emailSent
              ? 'Super administrator security verification required'
              : 'Verification challenge created, but email delivery failed',
          })
        }

        const isVitestMode = process.env.NODE_ENV === 'test' && process.env.VITEST === 'true'

        // Require verificationToken outside automated test helpers
        if (!parsed.data.verificationToken && !isVitestMode) {
          return res.status(401).json({
            error: 'Verification session is invalid or has expired. Please sign in again.',
            code: 'INVALID_VERIFICATION_SESSION',
          })
        }

        let expectedChallengeId: string | undefined
        if (parsed.data.verificationToken) {
          try {
            const decoded = jwt.verify(parsed.data.verificationToken, jwtSecret) as {
              userId?: string
              email?: string
              type?: string
              challengeId?: string
            }
            if (decoded.userId !== user.id || decoded.type !== 'sa_verify') {
              return res.status(401).json({
                error: 'Verification session is invalid or has expired. Please sign in again.',
                code: 'INVALID_VERIFICATION_SESSION',
              })
            }
            expectedChallengeId = decoded.challengeId
          } catch {
            return res.status(401).json({
              error: 'Verification session has expired. Please sign in again.',
              code: 'EXPIRED_VERIFICATION_SESSION',
            })
          }
        }

        // Verify security verification code in constant time against Neon Auth (Better Auth)
        const providedPin = (parsed.data.securityPin || '').trim()
        const saIdentifier = `super_admin_verify:${email}`
        let isPinValid = false

        // 1. Check Neon Auth verification table (Better Auth)
        try {
          const neonRes = await authPool.query(
            `SELECT value, "expiresAt" FROM neon_auth.verification
             WHERE identifier = $1 AND "expiresAt" > NOW()
             ORDER BY "createdAt" DESC LIMIT 1`,
            [saIdentifier]
          )
          if (neonRes.rows.length > 0) {
            const rawVal = String(neonRes.rows[0].value).trim()
            const colonIdx = rawVal.indexOf(':')
            const storedChallengeId = colonIdx >= 0 ? rawVal.slice(0, colonIdx) : undefined
            const expectedNeonCode = colonIdx >= 0 ? rawVal.slice(colonIdx + 1) : rawVal
            const challengeMatches = !expectedChallengeId || !storedChallengeId || storedChallengeId === expectedChallengeId
            const bufExpected = Buffer.from(expectedNeonCode)
            const bufProvided = Buffer.from(providedPin)
            if (challengeMatches && bufExpected.length === bufProvided.length && timingSafeEqual(bufExpected, bufProvided)) {
              isPinValid = true
            }
          }
        } catch {
          // neon_auth table query fallback
        }

        // 2. Check in-memory OTP fallback
        if (!isPinValid) {
          const memOtp = loginOtpStore.get(saIdentifier)
          if (memOtp && memOtp.expiresAt > Date.now()) {
            const challengeMatches = !expectedChallengeId || !memOtp.challengeId || memOtp.challengeId === expectedChallengeId
            const bufExpected = Buffer.from(memOtp.code.trim())
            const bufProvided = Buffer.from(providedPin)
            if (challengeMatches && bufExpected.length === bufProvided.length && timingSafeEqual(bufExpected, bufProvided)) {
              isPinValid = true
            }
          }
        }

        // 3. Environment static PIN fallback is strictly reserved for automated Vitest suites;
        //    live deployments ALWAYS enforce the single-use OTP emailed & stored in neon_auth.verification.
        const configuredEnvPin =
          process.env.VITEST === 'true' ? (process.env.SUPER_ADMIN_SECURITY_PIN || '').trim() : ''
        if (!isPinValid && configuredEnvPin) {
          const bufExpected = Buffer.from(configuredEnvPin)
          const bufProvided = Buffer.from(providedPin)
          if (bufExpected.length === bufProvided.length && timingSafeEqual(bufExpected, bufProvided)) {
            isPinValid = true
          }
        }

        if (!isPinValid) {
          const failLock = await recordSuperAdminFailure(prisma, email)
          audit({
            action: 'auth.super_admin.verify',
            actorId: user.id,
            actorRole: 'super_admin',
            outcome: 'failure',
            detail: { reason: 'invalid_security_pin' },
          })
          if (failLock.locked) {
            return res.status(429).json({
              error: 'Too many incorrect verification attempts. Super Admin access locked for 15 minutes.',
              code: 'SUPER_ADMIN_LOCKED',
            })
          }
          return res.status(401).json({
            error: `Invalid security verification code. ${failLock.remainingAttempts} attempt(s) remaining.`,
            code: 'INVALID_SECURITY_PIN',
          })
        }

        // Consume / delete the code from Neon Auth
        try {
          await authPool.query(`DELETE FROM neon_auth.verification WHERE identifier = $1`, [saIdentifier])
        } catch {
          // safe to ignore
        }
        loginOtpStore.delete(saIdentifier)

        // Success - clear lockout records and audit
        await clearSuperAdminLockout(prisma, email)
        audit({
          action: 'auth.super_admin.verify',
          actorId: user.id,
          actorRole: 'super_admin',
          outcome: 'success',
          detail: { provider: 'neon_auth_better_auth' },
        })
      }

      // Check institution status and license validity (Super Admins bypass)
      if (user.role !== 'super_admin' && user.school) {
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
          const expDate = new Date(user.school.expiresAt).toISOString().split('T')[0]
          return res.status(403).json({
            error: `Subscription expired on ${expDate}. Please contact administrator to renew your license.`,
            code: 'SUBSCRIPTION_EXPIRED',
            expiresAt: user.school.expiresAt,
          })
        }
      }

      // Super admin is the global platform administrator. They must never be
      // auto-bound or hijacked into an arbitrary tenant institution.
      // They are bound to the official EduTech Platform account.
      if (user.role === 'super_admin') {
        const isPlatformSchool = user.school?.domain === 'edutech' || user.school?.domain === 'main'
        if (user.schoolId && !isPlatformSchool) {
          ;(user as any).schoolId = null
          ;(user as any).school = null
          await prisma.user.update({
            where: { id: user.id },
            data: { schoolId: null },
          }).catch(() => {})
        }
        if (!user.schoolId) {
          const platformSchool = await prisma.school.findFirst({
            where: { domain: { in: ['edutech', 'main'] } },
            select: SCHOOL_AUTH_SELECT,
          })
          if (platformSchool) {
            user.schoolId = platformSchool.id
            user.school = platformSchool as any
            await prisma.user.update({
              where: { id: user.id },
              data: { schoolId: platformSchool.id },
            }).catch(() => {})
          }
        }
      }

      await issueSession(res, user)
      await issueBetterAuthSession(req, res, user, parsed.data.password)
      audit({
        action: 'auth.login.success',
        actorId: user.id,
        actorRole: user.role,
        schoolId: user.schoolId,
        outcome: 'success',
      })
      if (user.school) {
        await enrichSchoolAuthSummary(prisma, user.school)
      }

      const employeeMeta = await resolveEmployeeMetaForUser(prisma, user)
      res.json({ user: toPublicUser(user, employeeMeta) })
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ error: 'Validation failed', details: err.issues })
      }
      if (isDatabaseConnectivityError(err)) {
        console.error('[auth] login database unavailable:', err instanceof Error ? err.message : err)
        return res.status(503).json({
          error: 'Database is temporarily unavailable or waking up. Please try again in a few seconds.',
          code: 'DATABASE_UNAVAILABLE',
        })
      }
      console.error('[auth] login failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  async function resolveCurrentUserResponse(req: AuthenticatedRequest, res: Response, softUnauth: boolean) {
    try {
      if (!req.userId) {
        return softUnauth
          ? res.json({ authenticated: false, user: null })
          : res.status(401).json({ error: 'Authentication required' })
      }
      const user = isRuntimePrismaProxy(prisma)
        ? await fastFindUserWithSchoolByWhere('id', req.userId)
        : await prisma.user.findUnique({
            where: { id: req.userId },
            include: { school: { select: SCHOOL_AUTH_SELECT } },
          })
      if (!user || !user.isActive) {
        return softUnauth
          ? res.json({ authenticated: false, user: null })
          : res.status(401).json({ error: 'Authentication required' })
      }
      if (user.role !== 'super_admin' && user.school) {
        if (user.school.status === 'suspended' || user.school.status === 'inactive') {
          return res.status(403).json({ error: 'Institution is inactive or suspended', code: user.school.status })
        }
        if (user.school.expiresAt && new Date(user.school.expiresAt).getTime() < Date.now()) {
          return res.status(403).json({ error: 'Institution subscription has expired', code: 'SUBSCRIPTION_EXPIRED' })
        }
      }

      // Super admin is the global platform administrator. They must never be
      // auto-bound or hijacked into an arbitrary tenant institution.
      // They are bound to the official EduTech Platform account.
      if (user.role === 'super_admin') {
        const isPlatformSchool = user.school?.domain === 'edutech' || user.school?.domain === 'main'
        if (user.schoolId && !isPlatformSchool) {
          ;(user as any).schoolId = null
          ;(user as any).school = null
          await prisma.user.update({
            where: { id: user.id },
            data: { schoolId: null },
          }).catch(() => {})
        }
        if (!user.schoolId) {
          const platformSchool = await prisma.school.findFirst({
            where: { domain: { in: ['edutech', 'main'] } },
            select: SCHOOL_AUTH_SELECT,
          })
          if (platformSchool) {
            user.schoolId = platformSchool.id
            user.school = platformSchool as any
            await prisma.user.update({
              where: { id: user.id },
              data: { schoolId: platformSchool.id },
            }).catch(() => {})
          }
        }
      }

      if (user.school) {
        await enrichSchoolAuthSummary(prisma, user.school)
      }

      // If user authenticated via Better Auth, ensure legacy session & CSRF cookies are issued
      if (!req.cookies?.[SESSION_COOKIE]) {
        await issueSession(res, user)
      }

      const employeeMeta = await resolveEmployeeMetaForUser(prisma, user)
      const publicUser = toPublicUser(user, employeeMeta)
      return res.json(softUnauth ? { authenticated: true, user: publicUser } : { user: publicUser })
    } catch {
      return res.status(500).json({ error: 'Internal server error' })
    }
  }

  /** Silent session check for frontend boot (returns 200 authenticated:false when signed out to avoid browser 401 console errors). */
  router.get('/session', optionalAuth(prisma, jwtSecret), (req: AuthenticatedRequest, res: Response) => {
    return resolveCurrentUserResponse(req, res, true)
  })

  /** Current session — used by API clients and tests (returns 401 when unauthenticated). */
  router.get('/me', requireAuth(prisma, jwtSecret), (req: AuthenticatedRequest, res: Response) => {
    return resolveCurrentUserResponse(req, res, false)
  })

  /** Logout — revokes both server-side and Better Auth Neon sessions and clears cookies. */
  router.post('/logout', requireAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (req.sessionId) {
        invalidateSessionCache({ sessionId: req.sessionId, userId: req.userId })
        await prisma.session.updateMany({
          where: { id: req.sessionId },
          data: { revokedAt: new Date() },
        })
        await authPool.query('DELETE FROM neon_auth.session WHERE id::text = $1 OR token = $1', [req.sessionId]).catch(() => {})
      }
      if (req.cookies?.['better-auth.session_token'] || req.cookies?.['__Secure-better-auth.session_token']) {
        const { auth } = await import('../lib/better-auth')
        await auth.api.signOut({ headers: req.rawHeaders }).catch(() => {})
      }
      audit({
        action: 'auth.logout',
        actorId: req.userId,
        actorRole: req.userRole,
        schoolId: req.schoolId,
        outcome: 'success',
      })
    } catch (err) {
      console.error('[auth] logout revoke failed:', err instanceof Error ? err.message : err)
    }
    const secure = isCookieSecure()
    res.clearCookie(SESSION_COOKIE, { path: '/', secure, sameSite: secure ? 'none' : 'lax', httpOnly: true })
    res.clearCookie(CSRF_COOKIE, { path: '/', secure, sameSite: secure ? 'none' : 'lax' })
    for (const baCookie of BETTER_AUTH_SESSION_COOKIES) {
      res.clearCookie(baCookie, { path: '/', secure: baCookie.startsWith('__Secure-') ? true : secure, sameSite: secure ? 'none' : 'lax', httpOnly: true })
    }
    res.json({ success: true })
  })

  /** List active server sessions for the authenticated user. */
  router.get('/sessions', requireAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const now = new Date()
      const rows = await prisma.session.findMany({
        where: {
          userId: req.userId,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        orderBy: { createdAt: 'desc' },
        select: { id: true, createdAt: true, expiresAt: true },
      })
      res.json({
        sessions: rows.map((s) => ({
          id: s.id,
          current: s.id === req.sessionId,
          createdAt: s.createdAt.toISOString(),
          expiresAt: s.expiresAt.toISOString(),
        })),
      })
    } catch (err) {
      console.error('[auth] get sessions error:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /** Revoke a specific other session for the authenticated user. */
  router.delete('/sessions/:id', requireAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const targetId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
      if (!targetId) {
        return res.status(400).json({ error: 'Session ID is required' })
      }
      if (targetId === req.sessionId) {
        return res.status(400).json({ error: 'Cannot revoke the active current session; use logout instead' })
      }
      const updated = await prisma.session.updateMany({
        where: { id: targetId, userId: req.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      })
      invalidateSessionCache({ sessionId: targetId })
      const baDeleted = await authPool
        .query('DELETE FROM neon_auth.session WHERE id::text = $1 AND "userId"::text = $2', [targetId, req.userId])
        .then((r) => r.rowCount ?? 0)
        .catch(() => 0)
      if (updated.count === 0 && baDeleted === 0) {
        return res.status(404).json({ error: 'Session not found' })
      }
      audit({
        action: 'auth.session.revoke',
        actorId: req.userId,
        actorRole: req.userRole,
        schoolId: req.schoolId,
        resourceId: targetId,
        outcome: 'success',
      })
      res.json({ success: true })
    } catch (err) {
      console.error('[auth] revoke session error:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /** Revoke all other sessions except the active current session. */
  router.post('/sessions/revoke-others', requireAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const updated = await prisma.session.updateMany({
        where: {
          userId: req.userId,
          revokedAt: null,
          ...(req.sessionId ? { id: { not: req.sessionId } } : {}),
        },
        data: { revokedAt: new Date() },
      })
      if (req.userId) {
        invalidateSessionCache({ userId: req.userId })
        await revokeUserNeonAuthSessions(req.userId, req.sessionId)
      }
      audit({
        action: 'auth.session.revoke_others',
        actorId: req.userId,
        actorRole: req.userRole,
        schoolId: req.schoolId,
        outcome: 'success',
        detail: { revokedCount: updated.count },
      })
      res.json({ success: true, revokedCount: updated.count })
    } catch (err) {
      console.error('[auth] revoke other sessions error:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /** Return real account & institutional activity events from audit stream + Postgres sessions. */
  router.get('/activity', requireAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const memEvents = getAuditHistory({
        userId: req.userId,
        userRole: req.userRole,
        schoolId: req.schoolId,
        limit: 40,
      }).map((ev, i) => ({
        id: `aud-${ev.ts}-${i}`,
        action: ev.action,
        actorRole: ev.actorRole || null,
        resourceId: ev.resourceId || null,
        outcome: ev.outcome,
        timestamp: ev.ts,
      }))

      const dbSessions = await prisma.session.findMany({
        where: { userId: req.userId },
        orderBy: { createdAt: 'desc' },
        take: 15,
        select: { id: true, createdAt: true, revokedAt: true },
      })

      const sessionEvents = dbSessions.flatMap((s) => {
        const list = [
          {
            id: `sess-in-${s.id}`,
            action: 'auth.session.started',
            actorRole: req.userRole || null,
            resourceId: s.id,
            outcome: 'success',
            timestamp: s.createdAt.toISOString(),
          },
        ]
        if (s.revokedAt) {
          list.push({
            id: `sess-out-${s.id}`,
            action: 'auth.session.ended',
            actorRole: req.userRole || null,
            resourceId: s.id,
            outcome: 'success',
            timestamp: s.revokedAt.toISOString(),
          })
        }
        return list
      })

      const combined = [...memEvents, ...sessionEvents]
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
        .slice(0, 50)

      res.json({ logs: combined })
    } catch (err) {
      console.error('[auth] activity log error:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /**
   * Check if an admin email is available in the database before sending OTP.
   */
  router.get('/check-email', verifyPathLimiter, async (req: Request, res: Response) => {
    try {
      const email = (asCleanString(req.query.email) || '').toLowerCase()
      if (!email || !email.includes('@')) {
        return res.status(400).json({ available: false, error: 'Valid email address is required' })
      }
      const check = await isEmailAvailableForRegistration(email)
      return res.json(check)
    } catch (err) {
      console.error('[auth] check-email failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ available: false, error: 'Internal server error' })
    }
  })

  /**
   * Send verification OTP stored in Neon `neon_auth.verification` and delivered via backend SMTP.
   * Replaces legacy client-side EmailJS OTP generation for registration, email change, and password change.
   */
  router.post(
    '/send-verification-otp',
    optionalAuth(prisma, jwtSecret),
    requireTrustedOrigin(corsOrigin),
    loginLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = sendVerificationOtpSchema.safeParse(req.body)
        if (!parsed.success) {
          return res.status(400).json({ error: 'Valid email address and purpose are required' })
        }

        const purpose = parsed.data.purpose
        let targetEmail = parsed.data.email.trim().toLowerCase()

        if (purpose === 'registration') {
          const check = await isEmailAvailableForRegistration(targetEmail)
          if (!check.available) {
            return res.status(409).json({ error: check.error || 'Email is already registered' })
          }
        } else {
          if (!req.userId) {
            return res.status(401).json({ error: 'Authentication required' })
          }
          const currentUser = isRuntimePrismaProxy(prisma)
            ? await fastFindUserWithSchoolByWhere('id', req.userId)
            : await prisma.user.findUnique({
                where: { id: req.userId },
                select: { id: true, email: true, isActive: true },
              })
          if (!currentUser || !currentUser.isActive) {
            return res.status(401).json({ error: 'Authentication required' })
          }
          if (purpose === 'password_change') {
            targetEmail = currentUser.email.trim().toLowerCase()
          } else if (purpose === 'email_change') {
            if (targetEmail === currentUser.email.trim().toLowerCase()) {
              return res.status(400).json({ error: 'New email must be different from current email' })
            }
            const clash = isRuntimePrismaProxy(prisma)
              ? await fastFindUserWithSchoolByWhere('email', targetEmail)
              : await prisma.user.findUnique({ where: { email: targetEmail }, select: { id: true } })
            if (clash && clash.id !== currentUser.id) {
              return res.status(409).json({ error: 'This email is already in use by another account' })
            }
          }
        }

        const code = Math.floor(100000 + Math.random() * 900000).toString()
        const storeKey = `otp:${purpose}:${targetEmail}`

        loginOtpStore.set(storeKey, {
          code,
          expiresAt: Date.now() + 10 * 60 * 1000,
          attempts: 0,
        })
        await upsertNeonVerification(storeKey, code, 10).catch((err) => {
          console.warn('[auth] neon_auth.verification send-verification-otp sync failed:', err)
        })

        const mailResult = await sendOtpEmailDetailed(targetEmail, code, purpose)
        const emailSent = mailResult.sent
        const isVitest = process.env.VITEST === 'true'
        // Registration, email change, and password change all require real email delivery outside automated tests
        const requireEmailDelivery = !isVitest

        if (requireEmailDelivery && !emailSent) {
          loginOtpStore.delete(storeKey)
          await deleteNeonVerification(storeKey).catch(() => {})
          audit({
            action: 'auth.verification_otp.sent',
            actorId: req.userId,
            actorRole: req.userRole,
            outcome: 'failure',
            detail: {
              email: targetEmail,
              purpose,
              emailSent: false,
              provider: 'neon_auth_verification',
              ...(mailResult.error ? { emailError: mailResult.error } : {}),
            },
          })
          return res.status(503).json({
            error: mailResult.error
              ? `Could not send verification email: ${mailResult.error}`
              : 'Failed to send verification email. Please verify SMTP settings or try again.',
          })
        }

        audit({
          action: 'auth.verification_otp.sent',
          actorId: req.userId,
          actorRole: req.userRole,
          outcome: emailSent ? 'success' : 'failure',
          detail: {
            email: targetEmail,
            purpose,
            emailSent,
            provider: 'neon_auth_verification',
            ...(mailResult.error ? { emailError: mailResult.error } : {}),
          },
        })

        const exposeDevOtp = !requireEmailDelivery && !emailSent
        res.json({
          success: true,
          emailSent,
          message: emailSent ? 'Verification code sent to email' : 'Verification code generated',
          ...(mailResult.error ? { emailError: mailResult.error } : {}),
          ...(exposeDevOtp ? { code, demoCode: code } : {}),
        })
      } catch (err) {
        console.error('[auth] send-verification-otp failed:', err instanceof Error ? err.message : err)
        res.status(500).json({ error: 'Failed to send verification code' })
      }
    }
  )

  /**
   * Verify a 6-digit OTP against Neon `neon_auth.verification` and issue a short-lived signed verificationToken.
   */
  router.post(
    '/verify-otp',
    optionalAuth(prisma, jwtSecret),
    requireTrustedOrigin(corsOrigin),
    loginLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = verifyOtpSchema.safeParse(req.body)
        if (!parsed.success) {
          return res.status(400).json({ error: 'Valid email, code, and purpose are required' })
        }

        const email = parsed.data.email.trim().toLowerCase()
        const cleanCode = parsed.data.code.trim().toUpperCase()
        const purpose = parsed.data.purpose

        if ((purpose === 'email_change' || purpose === 'password_change') && !req.userId) {
          return res.status(401).json({ error: 'Authentication required' })
        }

        const storeKey = purpose === 'reset' ? `reset:${email}` : `otp:${purpose}:${email}`
        const check = await verifyOtpChallenge(storeKey, cleanCode)
        if (!check.ok) {
          return res.status(400).json({ error: check.error })
        }

        // Consume single-use OTP once verified; downstream submit endpoint checks the signed verificationToken in Neon.
        loginOtpStore.delete(storeKey)
        await deleteNeonVerification(storeKey).catch(() => {})

        const verificationToken = await issueVerifiedEmailToken(email, purpose, req.userId)
        res.json({
          success: true,
          verified: true,
          verificationToken,
        })
      } catch (err) {
        console.error('[auth] verify-otp failed:', err instanceof Error ? err.message : err)
        res.status(500).json({ error: 'Verification failed' })
      }
    }
  )

  /**
   * Institution Registration — creates a new School tenant and its primary
   * School Admin user atomically in the database.
   */
  router.post('/register-institution', botCheck, optionalAuth(prisma, jwtSecret), requireTrustedOrigin(corsOrigin), loginLimiter, turnstileCheck, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const parsed = registerInstitutionSchema.safeParse(req.body)
      if (!parsed.success) {
        return res.status(400).json({ error: 'Validation failed', details: parsed.error.issues })
      }

      const subdomain = (parsed.data.slug || parsed.data.subdomain || '').trim().toLowerCase()
      if (!subdomain) {
        return res.status(400).json({ error: 'Subdomain or slug is required' })
      }
      const adminEmail = parsed.data.adminEmail.trim().toLowerCase()

      // Email verification is mandatory in every environment (tests are the
      // only exception). A super_admin session used to be able to skip it,
      // which let an unverified address become an institution's login email.
      let emailVerifiedAt: Date | null = null
      if (parsed.data.verificationToken) {
        const tokenValid = await verifyAndConsumeEmailToken(
          parsed.data.verificationToken,
          adminEmail,
          'registration'
        )
        if (!tokenValid) {
          return res.status(400).json({
            error: 'Email verification is invalid or expired. Please verify your email again.',
            code: 'INVALID_EMAIL_VERIFICATION',
          })
        }
        emailVerifiedAt = new Date()
      } else if (process.env.VITEST !== 'true') {
        return res.status(400).json({
          error: 'Email verification is required before registering an institution.',
          code: 'EMAIL_VERIFICATION_REQUIRED',
        })
      }

      // Check subdomain uniqueness
      const existingSchool = await prisma.school.findFirst({
        where: { domain: subdomain },
      })
      if (existingSchool) {
        return res.status(409).json({ error: 'Institution subdomain is already taken' })
      }

      // Check admin email uniqueness
      const existingUser = await prisma.user.findUnique({
        where: { email: adminEmail },
      })
      if (existingUser) {
        if (existingUser.role === 'super_admin') {
          return res.status(409).json({ error: 'This email is reserved for system administration' })
        }
        if (existingUser.schoolId) {
          const activeSchool = await prisma.school.findUnique({
            where: { id: existingUser.schoolId },
            select: { id: true },
          })
          if (activeSchool) {
            return res.status(409).json({ error: 'Admin email is already registered' })
          }
        }
        // Orphan user from a previously deleted school -> clean up to allow registration
        await prisma.session.deleteMany({ where: { userId: existingUser.id } })
        await prisma.user.delete({ where: { id: existingUser.id } })
      }

      const passwordHash = await hashPassword(parsed.data.adminPassword)
      const schoolId = randomUUID()

      const result = await prisma.$transaction(async (tx) => {
        const school = await tx.school.create({
          data: {
            id: schoolId,
            name: parsed.data.name.trim(),
            nameBn: parsed.data.nameBn?.trim() || null,
            brandName: parsed.data.brandName?.trim() || parsed.data.name.trim(),
            brandColor: parsed.data.brandColor?.trim() || '#6366f1',
            logo: parsed.data.logo && !parsed.data.logo.startsWith('data:image/') ? parsed.data.logo : null,
            banner: parsed.data.banner && !parsed.data.banner.startsWith('data:image/') ? parsed.data.banner : null,
            bannerPosition: parsed.data.bannerPosition || '{"x":0,"y":0}',
            motto: parsed.data.motto?.trim() || null,
            mottoBn: parsed.data.mottoBn?.trim() || null,
            eiin: parsed.data.eiin?.trim() || null,
            website: parsed.data.website?.trim() || null,
            addressBn: parsed.data.addressBn?.trim() || null,
            domain: subdomain,
            email: parsed.data.email?.trim() || null,
            phone: parsed.data.phone?.trim() || null,
            address: parsed.data.address?.trim() || null,
            startTime: parsed.data.startTime?.trim() || '07:30',
            endTime: parsed.data.endTime?.trim() || '14:30',
            status: 'trial', // server-assigned — never caller-controlled
            plan: normalizePlanChoice(parsed.data.package),
            sessions: parsed.data.sessions
              ? (typeof parsed.data.sessions === 'string' ? parsed.data.sessions : JSON.stringify(parsed.data.sessions))
              : '["2025-26"]',
            breaks: parsed.data.breaks
              ? (typeof parsed.data.breaks === 'string' ? parsed.data.breaks : JSON.stringify(parsed.data.breaks))
              : '[]',
            storageMode: parsed.data.storageMode?.trim() || 'cloud',
            serverUrl: parsed.data.serverUrl?.trim() || null,
            folderName: parsed.data.folderName?.trim() || null,
            maxStudents: 500, // server-assigned license caps — adjusted by super_admin later
            maxTeachers: 50,
            billingCycle: 'monthly', // server-assigned — never caller-controlled
            paymentStatus: 'unpaid', // server-assigned — never caller-controlled
            expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30-day initial trial
          },
        })

        const user = await tx.user.create({
          data: {
            email: adminEmail,
            passwordHash,
            name: `${parsed.data.name.trim()} Admin`,
            role: 'school_admin',
            schoolId: school.id,
            isActive: true,
            emailVerifiedAt,
          },
        })

        return { school, user }
      })

      // Upload base64 media to Cloudflare R2 and persist MediaObject in Supabase DB
      let finalLogo = result.school.logo
      let finalBanner = result.school.banner
      if (parsed.data.logo && parsed.data.logo.startsWith('data:image/')) {
        finalLogo = await uploadBase64Media(storage, prisma, result.school.id, 'institution_logo', parsed.data.logo)
      }
      if (parsed.data.banner && parsed.data.banner.startsWith('data:image/')) {
        finalBanner = await uploadBase64Media(storage, prisma, result.school.id, 'institution_banner', parsed.data.banner)
      }

      if (finalLogo !== result.school.logo || finalBanner !== result.school.banner) {
        result.school = await prisma.school.update({
          where: { id: result.school.id },
          data: {
            logo: finalLogo,
            banner: finalBanner,
          },
        })
      }

      audit({
        action: 'institution.register',
        actorId: result.user.id,
        actorRole: 'school_admin',
        outcome: 'success',
        detail: { schoolId: result.school.id, domain: result.school.domain },
      })

      await syncSchoolToNeonAuth(result.school)
      await syncUserToNeonAuth({ ...result.user, school: result.school })

      res.status(201).json({
        success: true,
        id: result.school.id,
        name: result.school.name,
        slug: result.school.domain,
        domain: result.school.domain,
        school: {
          id: result.school.id,
          name: result.school.name,
          nameBn: result.school.nameBn,
          domain: result.school.domain,
          slug: result.school.domain,
          brandName: result.school.brandName,
          brandColor: result.school.brandColor,
          logo: result.school.logo,
          banner: result.school.banner,
          bannerPosition: result.school.bannerPosition,
          motto: result.school.motto,
          mottoBn: result.school.mottoBn,
          eiin: result.school.eiin,
          website: result.school.website,
          email: result.school.email,
          phone: result.school.phone,
          address: result.school.address,
          addressBn: result.school.addressBn,
          startTime: result.school.startTime,
          endTime: result.school.endTime,
          sessions: result.school.sessions,
          breaks: result.school.breaks,
          status: result.school.status,
          plan: result.school.plan,
          package: result.school.plan,
          storageMode: result.school.storageMode,
          serverUrl: result.school.serverUrl,
          folderName: result.school.folderName,
          maxStudents: result.school.maxStudents,
          maxTeachers: result.school.maxTeachers,
          billingCycle: result.school.billingCycle,
          paymentStatus: result.school.paymentStatus,
          expiresAt: result.school.expiresAt ? result.school.expiresAt.toISOString() : null,
          createdAt: result.school.createdAt.toISOString(),
        },
        user: toPublicUser({ ...result.user, school: result.school }),
      })
    } catch (err) {
      if (isUniqueViolation(err)) {
        return res.status(409).json({ error: 'Subdomain or admin email already in use' })
      }
      console.error('[auth] register-institution failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /**
   * Self-registration is disabled: users must be provisioned by an
   * administrator. This endpoint previously accepted arbitrary role + schoolId
   * from anonymous callers (cross-tenant privilege escalation).
   */
  router.post('/register', (_req: Request, res: Response) => {
    res.status(403).json({ error: 'Registration is disabled. Contact your administrator.' })
  })

  // Only super_admin can list accounts (centralized deny-by-default check)
  router.get('/accounts', requireAuth(prisma, jwtSecret), requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const users = await prisma.user.findMany({
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          avatar: true,
          isActive: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      })
      audit({
        action: 'auth.accounts.list',
        actorId: req.userId,
        actorRole: req.userRole,
        outcome: 'success',
        detail: { count: users.length },
      })
      res.json(users)
    } catch {
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  // Get super admin email (never returns password material)
  router.get('/super-admin', requireAuth(prisma, jwtSecret), requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const superAdmin =
        (await prisma.user.findFirst({ where: { id: req.userId, role: 'super_admin' } })) ??
        (await prisma.user.findFirst({ where: { role: 'super_admin' } }))
      if (!superAdmin) {
        return res.status(404).json({ error: 'Super admin not configured' })
      }
      audit({ action: 'auth.super_admin.read', actorId: req.userId, actorRole: req.userRole, outcome: 'success' })
      res.json({ email: superAdmin.email, hasCustomPassword: true })
    } catch {
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  // Update super admin email/password (verifies current password first)
  router.put('/super-admin', requireAuth(prisma, jwtSecret), requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const parsed = superAdminUpdateSchema.safeParse(req.body)
      if (!parsed.success) {
        return res.status(400).json({ error: 'Validation failed', details: parsed.error.issues })
      }
      const { email, password, verificationToken } = parsed.data

      const superAdmin =
        (await prisma.user.findFirst({ where: { id: req.userId, role: 'super_admin' } })) ??
        (await prisma.user.findFirst({ where: { role: 'super_admin' } }))
      if (!superAdmin) {
        return res.status(404).json({ error: 'Super admin not configured' })
      }

      const wantsPassword = password !== undefined
      const wantsEmail = email !== undefined && email.toLowerCase() !== superAdmin.email
      const targetEmail = wantsEmail ? email!.trim().toLowerCase() : null
      if (wantsPassword || wantsEmail) {
        const reauth = await verifyCredentialReauth({
          user: superAdmin,
          verificationToken,
          wantsEmail,
          targetEmail,
          wantsPassword,
        })
        if (!reauth.ok) {
          if (reauth.reason) {
            audit({
              action: 'auth.super_admin.update',
              actorId: req.userId,
              actorRole: req.userRole,
              outcome: 'failure',
              detail: { reason: reauth.reason },
            })
          }
          return res.status(reauth.status).json({ error: reauth.error })
        }
      }

      // Email conflict is detected before any write (fail fast for the
      // common case) — but the pre-check alone is NOT relied upon to prevent
      // races: the database unique constraint remains authoritative inside
      // the transaction below (P2002 → 409 with full rollback).
      let target: string | null = null
      if (wantsEmail) {
        target = email!.trim().toLowerCase()
        const clash = await prisma.user.findUnique({ where: { email: target } })
        if (clash && clash.id !== superAdmin.id) {
          audit({
            action: 'auth.super_admin.update',
            actorId: req.userId,
            actorRole: req.userRole,
            outcome: 'failure',
            detail: { reason: 'email_in_use' },
          })
          return res.status(409).json({ error: 'Email already in use' })
        }
      }

      // Argon2 hashing stays outside the transaction (expensive pure compute).
      const newHash = wantsPassword ? await hashPassword(password!) : null

      // Every credential write is one database transaction: the password
      // change, the email change and the session revocations either all
      // commit or none do. There are no non-database side effects in this
      // handler, so a conflict (409) can no longer leave a half-applied
      // credential change behind.
      try {
        await prisma.$transaction(async (tx) => {
          if (newHash) {
            await tx.user.update({ where: { id: superAdmin.id }, data: { passwordHash: newHash } })
            // Revoke every other session; the caller stays logged in
            await tx.session.updateMany({
              where: { userId: superAdmin.id, id: { not: req.sessionId ?? '' } },
              data: { revokedAt: new Date() },
            })
          }
          if (target !== null) {
            // The new address was just proven via OTP — record that proof.
            await tx.user.update({
              where: { id: superAdmin.id },
              data: { email: target, emailVerifiedAt: new Date() },
            })
          }
        })
      } catch (err) {
        // Concurrent email claim between the pre-check and commit → the
        // unique constraint fires and the whole transaction rolls back.
        if (isUniqueViolation(err)) {
          audit({
            action: 'auth.super_admin.update',
            actorId: req.userId,
            actorRole: req.userRole,
            outcome: 'failure',
            detail: { reason: 'email_in_use' },
          })
          return res.status(409).json({ error: 'Email already in use' })
        }
        throw err
      }

      // Sync neon_auth schema (user, credential account, and revoke other Better Auth sessions on password change)
      await syncUserToNeonAuth({
        ...superAdmin,
        email: target ?? superAdmin.email,
        passwordHash: newHash ?? superAdmin.passwordHash,
        emailVerifiedAt: target !== null ? new Date() : superAdmin.emailVerifiedAt,
      })
      if (newHash) {
        await revokeUserNeonAuthSessions(superAdmin.id, req.sessionId)
      }

      audit({
        action: 'auth.super_admin.update',
        actorId: req.userId,
        actorRole: req.userRole,
        outcome: 'success',
        detail: { emailChanged: wantsEmail, passwordChanged: wantsPassword },
      })
      if (wantsEmail && target) {
        scheduleBackgroundTask(sendSecurityNotificationEmail(superAdmin.email, 'email_changed', target))
      }
      if (wantsPassword) {
        scheduleBackgroundTask(sendSecurityNotificationEmail(target ?? superAdmin.email, 'password_changed'))
      }
      res.json({ success: true, email: target ?? superAdmin.email })
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ error: 'Validation failed', details: err.issues })
      }
      console.error('[auth] super-admin update failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  // Get active super admin login path (protected: super_admin only)
  router.get(
    '/super-admin-login-path',
    requireAuth(prisma, jwtSecret),
    requireRole('super_admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const activePath = await getActiveSuperAdminLoginPath(prisma, jwtSecret)
        const fallbackPath = await resolveLiveFallbackLoginPath()
        audit({
          action: 'auth.super_admin.login_path_read',
          actorId: req.userId,
          actorRole: req.userRole,
          outcome: 'success',
        })
        res.json({ loginPath: activePath, defaultPath: fallbackPath })
      } catch (err) {
        console.error('[auth] get super-admin-login-path error:', err instanceof Error ? err.message : 'unknown')
        res.status(500).json({ error: 'Internal server error' })
      }
    }
  )

  // Update super admin login path: encrypt in PostgreSQL + atomically update .env (protected: super_admin only)
  router.put(
    '/super-admin-login-path',
    requireTrustedOrigin(corsOrigin),
    loginPathMutationLimiter,
    requireAuth(prisma, jwtSecret),
    requireRole('super_admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = updateLoginPathSchema.safeParse(req.body)
        if (!parsed.success) {
          return res.status(400).json({ error: 'Validation failed', details: parsed.error.issues })
        }
        const clean = parsed.data.loginPath.trim().replace(/^\/+|\/+$/g, '')
        if (RESERVED_LOGIN_PATHS.has(clean.toLowerCase())) {
          return res.status(400).json({ error: `Path "${clean}" is a reserved system path` })
        }

        // Synchronize .env atomically BEFORE DB commit so integrity failures abort cleanly.
        const envResult = await syncLoginPathToEnv(clean)

        // Update in-memory fallback immediately so stale startup env never validates.
        process.env.VITE_LOGIN_PATH = `/${clean}`
        if (process.env.SUPER_ADMIN_LOGIN_PATH !== undefined) {
          process.env.SUPER_ADMIN_LOGIN_PATH = clean
        }

        const sealedValue = sealLoginPath(clean, jwtSecret)
        await prisma.systemConfig.upsert({
          where: { key: 'super_admin_login_path' },
          update: { value: sealedValue },
          create: { key: 'super_admin_login_path', value: sealedValue },
        })

        // NEVER log plaintext secret path into container stdout audit trail.
        audit({
          action: 'auth.super_admin.login_path_update',
          actorId: req.userId,
          actorRole: req.userRole,
          outcome: 'success',
          detail: {
            pathLength: clean.length,
            envSynced: envResult.envSynced,
            envSyncStatus: envResult.envSyncStatus,
            dbEncrypted: true,
          },
        })

        res.json({
          success: true,
          loginPath: clean,
          envSynced: envResult.envSynced,
          envSyncStatus: envResult.envSyncStatus,
        })
      } catch (err) {
        if (err instanceof EnvIntegrityError) {
          return res.status(400).json({ error: err.message })
        }
        console.error('[auth] update super-admin-login-path error:', err instanceof Error ? err.message : 'unknown')
        res.status(500).json({ error: 'Internal server error' })
      }
    }
  )

  // Reset super admin login path override to live .env default (protected: super_admin only)
  router.delete(
    '/super-admin-login-path',
    requireTrustedOrigin(corsOrigin),
    loginPathMutationLimiter,
    requireAuth(prisma, jwtSecret),
    requireRole('super_admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        await prisma.systemConfig.deleteMany({
          where: { key: 'super_admin_login_path' },
        })

        const fallback = await resolveLiveFallbackLoginPath()

        audit({
          action: 'auth.super_admin.login_path_reset',
          actorId: req.userId,
          actorRole: req.userRole,
          outcome: 'success',
        })

        res.json({ success: true, loginPath: fallback })
      } catch (err) {
        console.error('[auth] reset super-admin-login-path error:', err instanceof Error ? err.message : 'unknown')
        res.status(500).json({ error: 'Internal server error' })
      }
    }
  )

  // Update authenticated user's credentials (email and/or password)
  router.put('/credentials', requireAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const parsed = updateCredentialsSchema.safeParse(req.body)
      if (!parsed.success) {
        return res.status(400).json({ error: 'Validation failed', details: parsed.error.issues })
      }
      const { email, password, verificationToken } = parsed.data

      const user = await prisma.user.findUnique({
        where: { id: req.userId! },
        include: { school: { select: SCHOOL_AUTH_SELECT } },
      })
      if (!user) {
        return res.status(404).json({ error: 'User not found' })
      }

      const wantsPassword = password !== undefined
      const wantsEmail = email !== undefined && email.trim().toLowerCase() !== user.email.toLowerCase()

      if (!wantsPassword && !wantsEmail) {
        return res.json({ success: true, user: toPublicUser(user) })
      }

      const targetEmailPreview = wantsEmail ? email!.trim().toLowerCase() : null
      const reauth = await verifyCredentialReauth({
        user,
        verificationToken,
        wantsEmail,
        targetEmail: targetEmailPreview,
        wantsPassword,
      })
      if (!reauth.ok) {
        if (reauth.reason) {
          audit({
            action: 'auth.credentials.update',
            actorId: req.userId,
            actorRole: req.userRole,
            outcome: 'failure',
            detail: { reason: reauth.reason },
          })
        }
        return res.status(reauth.status).json({ error: reauth.error })
      }

      let targetEmail: string | null = null
      if (wantsEmail) {
        targetEmail = email!.trim().toLowerCase()
        const clash = await prisma.user.findUnique({ where: { email: targetEmail } })
        if (clash && clash.id !== user.id) {
          audit({
            action: 'auth.credentials.update',
            actorId: req.userId,
            actorRole: req.userRole,
            outcome: 'failure',
            detail: { reason: 'email_in_use' },
          })
          return res.status(409).json({ error: 'Email already in use' })
        }
      }

      const newHash = wantsPassword ? await hashPassword(password!) : null

      let updatedUser = user
      try {
        await prisma.$transaction(async (tx) => {
          const updateData: { passwordHash?: string; email?: string; emailVerifiedAt?: Date } = {}
          if (newHash) updateData.passwordHash = newHash
          if (targetEmail !== null) {
            updateData.email = targetEmail
            // The new address was just proven via OTP — record that proof.
            updateData.emailVerifiedAt = new Date()
          }

          updatedUser = await tx.user.update({
            where: { id: user.id },
            data: updateData,
            include: { school: { select: SCHOOL_AUTH_SELECT } },
          })

          if (newHash) {
            // Revoke every other session; the caller stays logged in
            await tx.session.updateMany({
              where: { userId: user.id, id: { not: req.sessionId ?? '' } },
              data: { revokedAt: new Date() },
            })
          }
        })
      } catch (err) {
        if (isUniqueViolation(err)) {
          return res.status(409).json({ error: 'Email already in use' })
        }
        throw err
      }

      await syncUserToNeonAuth(updatedUser)
      invalidateSessionCache({ userId: user.id })
      if (newHash) {
        await revokeUserNeonAuthSessions(user.id, req.sessionId)
      }

      audit({
        action: 'auth.credentials.update',
        actorId: req.userId,
        actorRole: req.userRole,
        outcome: 'success',
        detail: { emailChanged: wantsEmail, passwordChanged: wantsPassword },
      })
      if (wantsEmail && targetEmail) {
        scheduleBackgroundTask(sendSecurityNotificationEmail(user.email, 'email_changed', targetEmail))
      }
      if (wantsPassword) {
        scheduleBackgroundTask(sendSecurityNotificationEmail(targetEmail ?? user.email, 'password_changed'))
      }

      res.json({ success: true, user: toPublicUser(updatedUser) })
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ error: 'Validation failed', details: err.issues })
      }
      console.error('[auth] credentials update failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /**
   * Send reset password OTP.
   * If isSuperAdmin is specified, verifies that the email matches SUPER_ADMIN_EMAIL from .env.
   */
  router.post('/send-reset-otp', botCheck, loginLimiter, turnstileCheck, async (req: Request, res: Response) => {
    try {
      const email = req.body?.email ? String(req.body.email).trim().toLowerCase() : ''
      const isSuperAdmin = Boolean(req.body?.isSuperAdmin)

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Valid email address is required' })
      }

      const envSuper = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase()
      if (isSuperAdmin) {
        if (!envSuper || email !== envSuper) {
          return res.status(400).json({
            error: 'Email does not match the super admin email configured in .env',
          })
        }
        const user = isRuntimePrismaProxy(prisma)
          ? await fastFindUserWithSchoolByWhere('email', email)
          : await prisma.user.findFirst({
              where: { email, role: 'super_admin', isActive: true },
            })
        if (!user || user.role !== 'super_admin' || !user.isActive) {
          return res.status(404).json({ error: 'Super Admin account not found' })
        }
      } else {
        const user = isRuntimePrismaProxy(prisma)
          ? await fastFindUserWithSchoolByWhere('email', email)
          : await prisma.user.findUnique({ where: { email } })
        if (!user || !user.isActive) {
          return res.status(404).json({ error: 'Account not found' })
        }
      }

      const code = Math.floor(100000 + Math.random() * 900000).toString()
      loginOtpStore.set(`reset:${email}`, {
        code,
        expiresAt: Date.now() + 10 * 60 * 1000,
        attempts: 0,
      })

      // Store in neon_auth.verification table
      try {
        await upsertNeonVerification(`reset:${email}`, code, 10)
      } catch (err) {
        console.warn('[auth] neon_auth.verification send-reset-otp fallback:', err)
      }

      const mailResult = await sendOtpEmailDetailed(email, code, 'reset')
      const emailSent = mailResult.sent
      const requireEmailDelivery = process.env.VITEST !== 'true'

      audit({
        action: 'auth.password_reset_otp.sent',
        outcome: emailSent ? 'success' : 'failure',
        detail: {
          email,
          isSuperAdmin,
          emailSent,
          ...(mailResult.error ? { emailError: mailResult.error } : {}),
        },
      })

      if (requireEmailDelivery && !emailSent) {
        loginOtpStore.delete(`reset:${email}`)
        await deleteNeonVerification(`reset:${email}`).catch(() => {})
        return res.status(503).json({
          error: mailResult.error
            ? `Could not send verification email: ${mailResult.error}`
            : 'Failed to send verification email. Please check SMTP configuration.',
        })
      }

      const exposeDevOtp = !requireEmailDelivery && !emailSent

      res.json({
        success: true,
        emailSent,
        ...(mailResult.error ? { emailError: mailResult.error } : {}),
        ...(exposeDevOtp ? { code, demoCode: code } : {}),
        message: emailSent ? 'Verification code sent to email' : 'Verification code generated',
      })
    } catch (err) {
      console.error('[auth] send-reset-otp failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Failed to generate verification code' })
    }
  })

  // Reset password via verified OTP code (for users who forgot their password)
  router.post('/reset-password', loginLimiter, async (req: Request, res: Response) => {
    try {
      const parsed = resetPasswordSchema.safeParse(req.body)
      if (!parsed.success) {
        return res.status(400).json({ error: 'Validation failed', details: parsed.error.issues })
      }
      const { email, newPassword, code, verificationToken } = parsed.data
      const targetEmail = email.trim().toLowerCase()
      const cleanCode = code ? code.trim().toUpperCase() : ''

      let otpVerified = false
      const resetKey = `reset:${targetEmail}`

      if (verificationToken) {
        otpVerified = await verifyAndConsumeEmailToken(verificationToken, targetEmail, 'reset')
      }
      if (!otpVerified && cleanCode) {
        const check = await verifyOtpChallenge(resetKey, cleanCode)
        if (!check.ok) {
          return res.status(400).json({ error: check.error })
        }
        otpVerified = true
      }

      if (!otpVerified) {
        return res.status(400).json({ error: 'Invalid or expired verification code' })
      }

      const user = isRuntimePrismaProxy(prisma)
        ? await fastFindUserWithSchoolByWhere('email', targetEmail)
        : await prisma.user.findUnique({
            where: { email: targetEmail },
          })

      if (!user || !user.isActive) {
        return res.status(404).json({ error: 'No active account found with this email' })
      }

      // If super_admin, verify email matches SUPER_ADMIN_EMAIL from .env
      if (user.role === 'super_admin') {
        const envSuper = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase()
        if (envSuper && targetEmail !== envSuper) {
          return res.status(403).json({ error: 'Cannot reset super admin password for unlisted email' })
        }
      }

      loginOtpStore.delete(resetKey)
      await deleteNeonVerification(resetKey).catch(() => {})

      const newHash = await hashPassword(newPassword)

      const updatedAfterReset = await prisma.$transaction(async (tx) => {
        const u = await tx.user.update({
          where: { id: user.id },
          data: { passwordHash: newHash },
        })
        await tx.session.updateMany({
          where: { userId: user.id },
          data: { revokedAt: new Date() },
        })
        return u
      })

      await syncUserToNeonAuth(updatedAfterReset)
      invalidateSessionCache({ userId: user.id })
      await revokeUserNeonAuthSessions(user.id)

      audit({
        action: 'auth.password.reset',
        actorId: user.id,
        actorRole: user.role,
        outcome: 'success',
      })
      scheduleBackgroundTask(sendSecurityNotificationEmail(targetEmail, 'password_changed'))

      res.json({ success: true })
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ error: 'Validation failed', details: err.issues })
      }
      console.error('[auth] reset-password failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /**
   * Send login OTP for other mail services (Proton Mail, Outlook, Yahoo, custom domain)
   * or Super Admin verification resend (when a valid sa_verify token is supplied).
   */
  router.post('/send-login-otp', botCheck, requireTrustedOrigin(corsOrigin), loginLimiter, turnstileCheck, async (req: Request, res: Response) => {
    try {
      const email = req.body?.email ? String(req.body.email).trim().toLowerCase() : ''
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Valid email address is required' })
      }

      const verificationToken = typeof req.body?.verificationToken === 'string' ? req.body.verificationToken.trim() : ''
      let allowSuperAdminResend = false
      let resendChallengeId: string | undefined
      if (verificationToken) {
        try {
          const decoded = jwt.verify(verificationToken, jwtSecret) as {
            email?: string
            type?: string
            challengeId?: string
          }
          if (decoded.type === 'sa_verify' && decoded.email?.toLowerCase() === email) {
            allowSuperAdminResend = true
            resendChallengeId = decoded.challengeId
          }
        } catch {
          return res.status(401).json({ error: 'Verification session expired. Please sign in again.' })
        }
      }

      // Never allow unauthenticated OTP generation for Super Admin accounts without an active step-1 sa_verify challenge
      const envSuper = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase()
      if (!allowSuperAdminResend) {
        const maybeSuper =
          (envSuper && email === envSuper) ||
          Boolean(
            await prisma.user
              .findFirst({ where: { email, role: 'super_admin' }, select: { id: true } })
              .catch(() => null)
          )
        if (maybeSuper) {
          return res.status(403).json({
            error: 'Super Administrator verification requires credential authentication first.',
          })
        }
      }

      const code = Math.floor(100000 + Math.random() * 900000).toString()
      if (allowSuperAdminResend) {
        const saIdentifier = `super_admin_verify:${email}`
        const challengeId = resendChallengeId || randomUUID()
        loginOtpStore.set(saIdentifier, {
          code,
          challengeId,
          expiresAt: Date.now() + 10 * 60 * 1000,
          attempts: 0,
        })
        try {
          await upsertNeonVerification(saIdentifier, `${challengeId}:${code}`, 10)
        } catch (err) {
          console.warn('[auth] neon_auth.verification send-login-otp sync failed:', err)
        }
      } else {
        loginOtpStore.set(email, {
          code,
          expiresAt: Date.now() + 10 * 60 * 1000, // 10 minutes
          attempts: 0,
        })
        try {
          await upsertNeonVerification(email, code, 10)
        } catch (err) {
          console.warn('[auth] neon_auth.verification send-login-otp sync failed:', err)
        }
      }

      const mailResult = await sendOtpEmailDetailed(email, code, 'login')
      const emailSent = mailResult.sent
      const requireEmailDelivery = process.env.VITEST !== 'true'

      audit({
        action: 'auth.login_otp.sent',
        outcome: emailSent ? 'success' : 'failure',
        detail: {
          email,
          provider: 'neon_auth_better_auth',
          emailSent,
          ...(mailResult.error ? { emailError: mailResult.error } : {}),
        },
      })

      if (requireEmailDelivery && !emailSent) {
        return res.status(503).json({
          error: mailResult.error
            ? `Could not send verification email: ${mailResult.error}`
            : 'Failed to send verification email. Please check SMTP configuration.',
        })
      }

      const exposeDevOtp = !requireEmailDelivery && !emailSent

      res.json({
        success: true,
        emailSent,
        message: emailSent ? 'Verification code sent to your email' : 'Verification code generated',
        ...(mailResult.error ? { emailError: mailResult.error } : {}),
        ...(exposeDevOtp ? { code, verificationCode: code, demoCode: code } : {}),
      })
    } catch (err) {
      console.error('[auth] send-login-otp failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Failed to generate verification code' })
    }
  })



  /**
   * Passwordless / Other Mail authentication (e.g. Proton Mail, Outlook, custom domain).
   * Verifies OTP, matches existing account/teacher/student, and dual-issues session cookies.
   */
  router.post('/email-login', requireTrustedOrigin(corsOrigin), loginIpBurstLimiter, loginLimiter, async (req: Request, res: Response) => {
    try {
      const parsed = emailLoginSchema.safeParse(req.body)
      if (!parsed.success) {
        return res.status(400).json({ error: 'Validation failed', details: parsed.error.issues })
      }
      const targetEmail = parsed.data.email.trim().toLowerCase()
      const { code, institution } = parsed.data
      const cleanCode = code.trim().toUpperCase()

      // Verify OTP code authoritatively (no client-side verified flag bypass)
      let otpValid = false
      const entry = loginOtpStore.get(targetEmail)
      if (entry) {
        if (entry.expiresAt < Date.now()) {
          loginOtpStore.delete(targetEmail)
          return res.status(400).json({ error: 'Verification code expired' })
        }
        const expectedBuf = Buffer.from(entry.code.trim().toUpperCase())
        const providedBuf = Buffer.from(cleanCode)
        if (expectedBuf.length !== providedBuf.length || !timingSafeEqual(expectedBuf, providedBuf)) {
          entry.attempts++
          if (entry.attempts >= 5) {
            loginOtpStore.delete(targetEmail)
            return res.status(400).json({ error: 'Too many invalid attempts. Please request a new code.' })
          }
          return res.status(400).json({ error: 'Invalid verification code' })
        }
        otpValid = true
        loginOtpStore.delete(targetEmail)
      } else {
        try {
          const neonRes = await authPool.query(
            `SELECT value FROM neon_auth.verification WHERE identifier = $1 AND "expiresAt" > NOW() ORDER BY "createdAt" DESC LIMIT 1`,
            [targetEmail]
          )
          if (neonRes.rows.length > 0) {
            const expectedBuf = Buffer.from(String(neonRes.rows[0].value).trim().toUpperCase())
            const providedBuf = Buffer.from(cleanCode)
            if (expectedBuf.length === providedBuf.length && timingSafeEqual(expectedBuf, providedBuf)) {
              otpValid = true
            }
          }
        } catch {
          /* ignore */
        }
      }

      if (!otpValid) {
        return res.status(400).json({ error: 'Invalid or expired verification code' })
      }

      const requestedInstitution = asCleanString(institution)
      const instScope = requestedInstitution
        ? {
            school: {
              OR: [
                { domain: { equals: requestedInstitution, mode: 'insensitive' as const } },
                { id: requestedInstitution },
              ],
            },
          }
        : {}

      // 1. Check existing user
      let user = await prisma.user.findUnique({
        where: { email: targetEmail },
        include: { school: { select: SCHOOL_AUTH_SELECT } },
      })
      if (user && requestedInstitution && !doesUserBelongToInstitution(user, requestedInstitution)) {
        user = null
      }

      // 2. Check Teacher
      if (!user) {
        const teacher = await prisma.teacher.findFirst({
          where: { email: { equals: targetEmail, mode: 'insensitive' }, ...instScope },
          include: { school: { select: SCHOOL_AUTH_SELECT } },
        })
        if (teacher) {
          user = await prisma.user.create({
            data: {
              email: targetEmail,
              name: teacher.nameEn || teacher.nameBn || targetEmail.split('@')[0],
              role: 'teacher',
              schoolId: teacher.schoolId,
              passwordHash: await hashPassword(randomUUID()),
              isActive: true,
            },
            include: { school: { select: SCHOOL_AUTH_SELECT } },
          })
        }
      }

      // 3. Check Student
      if (!user) {
        const student = await prisma.student.findFirst({
          where: { email: { equals: targetEmail, mode: 'insensitive' }, ...instScope },
          include: { school: { select: SCHOOL_AUTH_SELECT } },
        })
        if (student) {
          user = await prisma.user.create({
            data: {
              email: targetEmail,
              name: student.nameEn || student.nameBn || targetEmail.split('@')[0],
              role: 'student',
              schoolId: student.schoolId,
              passwordHash: await hashPassword(randomUUID()),
              isActive: true,
            },
            include: { school: { select: SCHOOL_AUTH_SELECT } },
          })
        }
      }

      if (!user || !doesUserBelongToInstitution(user, requestedInstitution)) {
        return res.status(401).json({ error: 'No active account found for this email' })
      }

      // Super Admin must always authenticate with password + 2-step verification (never passwordless OTP bypass)
      if (user.role === 'super_admin') {
        return res.status(403).json({
          error: 'Super Administrator must authenticate via the 2-step verification portal.',
          code: 'SUPER_ADMIN_VERIFICATION_REQUIRED',
        })
      }

      try {
        await authPool.query(`DELETE FROM neon_auth.verification WHERE identifier = $1`, [targetEmail])
      } catch {
        /* ignore */
      }

      if (!user.isActive) {
        return res.status(401).json({ error: 'Account is deactivated' })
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

      // Dual-issue both legacy session/CSRF and genuine Better Auth Neon session
      await issueSession(res, user)
      await issueBetterAuthSession(req, res, user)

      audit({
        action: 'auth.email_login.success',
        actorId: user.id,
        actorRole: user.role,
        outcome: 'success',
        detail: { email: user.email, provider: 'email_auth' },
      })

      res.json({ user: toPublicUser(user) })
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ error: 'Validation failed', details: err.issues })
      }
      console.error('[auth] email-login failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Authentication failed' })
    }
  })

  /**
   * Set/reset an employee account password by staffId (school_admin, hr_admin, or super_admin).
   */
  router.post(
    '/staff-password',
    requireAuth(prisma, jwtSecret),
    requireRole('school_admin', 'hr_admin', 'super_admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const schema = z.object({
          staffId: z.string().min(1).max(100),
          password: z.string().min(4).max(128),
          name: z.string().max(200).optional(),
          email: z.string().max(254).optional(),
        })
        const parsed = schema.safeParse(req.body)
        if (!parsed.success) {
          return res.status(400).json({ error: 'Validation failed', details: parsed.error.issues })
        }
        const cleanStaffId = parsed.data.staffId.trim()
        const newPasswordHash = await hashPassword(parsed.data.password.trim())

        const schoolId = req.userRole === 'super_admin'
          ? (req.headers['x-school-id'] as string) || req.schoolId || ''
          : req.schoolId || ''

        const teacher = await prisma.teacher.findFirst({
          where: {
            ...(schoolId ? { schoolId } : {}),
            id: { equals: cleanStaffId, mode: 'insensitive' },
          },
        })

        const targetSchoolId = teacher?.schoolId || schoolId
        if (!targetSchoolId) {
          return res.status(404).json({ error: 'Employee or school not found' })
        }

        const empId = teacher?.id || cleanStaffId
        const syntheticEmail = buildEmployeeAuthEmail(empId, targetSchoolId)
        const candidateEmails = [syntheticEmail, teacher?.email?.trim().toLowerCase(), parsed.data.email?.trim().toLowerCase()].filter(Boolean) as string[]

        const existingUser = await prisma.user.findFirst({
          where: {
            schoolId: targetSchoolId,
            role: 'teacher',
            email: { in: candidateEmails },
          },
        })

        if (existingUser) {
          const updatedEmp = await prisma.$transaction(async (tx) => {
            const u = await tx.user.update({
              where: { id: existingUser.id },
              data: { passwordHash: newPasswordHash },
            })
            await tx.session.updateMany({
              where: { userId: existingUser.id },
              data: { revokedAt: new Date() },
            })
            return u
          })
          await syncUserToNeonAuth(updatedEmp)
          await revokeUserNeonAuthSessions(existingUser.id)
        } else if (teacher) {
          await ensureEmployeeAuthUser(prisma, teacher, parsed.data.password.trim())
        } else {
          const upsertedEmp = await prisma.user.upsert({
            where: { email: syntheticEmail },
            update: { passwordHash: newPasswordHash },
            create: {
              email: syntheticEmail,
              passwordHash: newPasswordHash,
              name: parsed.data.name || empId,
              role: 'teacher',
              schoolId: targetSchoolId,
              isActive: true,
            },
          })
          await syncUserToNeonAuth(upsertedEmp)
        }

        res.json({ success: true })
      } catch (err) {
        console.error('[auth] staff-password failed:', err instanceof Error ? err.message : err)
        res.status(500).json({ error: 'Internal server error' })
      }
    }
  )

  const updateThemeSchema = z.object({
    theme: z.enum(['light', 'dark', 'system']),
    updatedAt: z.number().finite().nonnegative().optional(),
  })

  /** Read the signed-in user's account-level theme preference across all devices. */
  router.get('/theme', requireAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.userId! },
        select: { id: true, theme: true, themeUpdatedAt: true },
      })
      if (!user) {
        return res.status(404).json({ error: 'User not found' })
      }
      res.json({
        theme: normalizeUserTheme(user.theme),
        updatedAt: Number(user.themeUpdatedAt || 0),
      })
    } catch (err) {
      console.error('[auth] get theme failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /** Persist the signed-in user's theme preference scoped strictly to their account (req.userId). */
  router.put('/theme', requireAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const parsed = updateThemeSchema.safeParse(req.body)
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid theme payload', details: parsed.error.issues })
      }

      const incomingUpdatedAt = parsed.data.updatedAt ?? Date.now()
      const current = await prisma.user.findUnique({
        where: { id: req.userId! },
        select: { id: true, theme: true, themeUpdatedAt: true },
      })
      if (!current) {
        return res.status(404).json({ error: 'User not found' })
      }

      const currentUpdatedAt = Number(current.themeUpdatedAt || 0)
      if (parsed.data.updatedAt !== undefined && currentUpdatedAt > incomingUpdatedAt) {
        return res.json({
          success: true,
          theme: normalizeUserTheme(current.theme),
          updatedAt: currentUpdatedAt,
        })
      }

      const updated = await prisma.user.update({
        where: { id: req.userId! },
        data: {
          theme: parsed.data.theme,
          themeUpdatedAt: incomingUpdatedAt,
        },
        select: { id: true, theme: true, themeUpdatedAt: true },
      })

      res.json({
        success: true,
        theme: normalizeUserTheme(updated.theme),
        updatedAt: Number(updated.themeUpdatedAt || incomingUpdatedAt),
      })
    } catch (err) {
      console.error('[auth] update theme failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  return router
}
