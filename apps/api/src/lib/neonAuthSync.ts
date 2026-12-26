import crypto from 'node:crypto'
import type { Request, Response } from 'express'
import type { PrismaClient, User } from '@prisma/client'
import type { Pool } from 'pg'
import { fromNodeHeaders } from 'better-auth/node'
import { makeSignature } from 'better-auth/crypto'
import { auth, authPool } from './better-auth.js'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_RE.test(value.trim())
}

export interface NeonSchoolSyncInput {
  id: string
  name: string
  domain?: string | null
  logo?: string | null
  createdAt?: Date | null
}

export interface NeonUserSyncInput {
  id: string
  email: string
  name?: string | null
  role: string
  avatar?: string | null
  isActive: boolean
  passwordHash: string
  /** Set only when an OTP proved control of the mailbox; null/undefined = unverified. */
  emailVerifiedAt?: Date | null
  schoolId?: string | null
  createdAt?: Date | null
  updatedAt?: Date | null
  school?: NeonSchoolSyncInput | null
}

/**
 * Upsert an institution school into Better Auth's `neon_auth.organization` table.
 */
export async function syncSchoolToNeonAuth(
  school: NeonSchoolSyncInput,
  pool: Pool = authPool
): Promise<void> {
  if (!isUuid(school.id) || !process.env.DATABASE_URL) return
  const slug = (school.domain || school.id)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/^-+|-+$/g, '') || school.id
  try {
    await pool.query(
      `DELETE FROM neon_auth.organization WHERE slug = $1 AND id <> $2::uuid`,
      [slug, school.id]
    ).catch(() => {})
    await pool.query(
      `INSERT INTO neon_auth.organization ("id", "name", "slug", "logo", "createdAt")
       VALUES ($1::uuid, $2, $3, $4, $5)
       ON CONFLICT ("id") DO UPDATE SET
         "name" = EXCLUDED."name",
         "slug" = EXCLUDED."slug",
         "logo" = EXCLUDED."logo"`,
      [school.id, school.name, slug, school.logo || null, school.createdAt || new Date()]
    )
  } catch {
    // neon_auth schema may be absent in unit-test or isolated DB environments
  }
}

/**
 * Upsert a user, their Argon2id credential account, and organization membership into `neon_auth`.
 */
export async function syncUserToNeonAuth(
  user: NeonUserSyncInput,
  pool: Pool = authPool
): Promise<void> {
  if (!isUuid(user.id) || !process.env.DATABASE_URL) return
  const emailLower = user.email.trim().toLowerCase()
  const displayName = user.name?.trim() || emailLower.split('@')[0]
  const now = new Date()

  try {
    if (user.school) {
      await syncSchoolToNeonAuth(user.school, pool)
    }

    await pool.query(
      `DELETE FROM neon_auth.user WHERE lower(email) = lower($1) AND id <> $2::uuid`,
      [emailLower, user.id]
    ).catch(() => {})

    // emailVerified mirrors the app's own proof flag — never assumed true.
    const emailVerified = Boolean(user.emailVerifiedAt)

    await pool.query(
      `INSERT INTO neon_auth.user ("id", "name", "email", "emailVerified", "image", "role", "banned", "createdAt", "updatedAt")
       VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT ("id") DO UPDATE SET
         "name" = EXCLUDED."name",
         "email" = EXCLUDED."email",
         "emailVerified" = EXCLUDED."emailVerified",
         "image" = COALESCE(EXCLUDED."image", neon_auth.user."image"),
         "role" = EXCLUDED."role",
         "banned" = EXCLUDED."banned",
         "updatedAt" = EXCLUDED."updatedAt"`,
      [
        user.id,
        displayName,
        emailLower,
        emailVerified,
        user.avatar || null,
        user.role,
        !user.isActive,
        user.createdAt || now,
        user.updatedAt || now,
      ]
    )

    // Ensure a single credential account row linked to user.id
    const updatedAcc = await pool.query(
      `UPDATE neon_auth.account
       SET "password" = $1, "accountId" = $2, "updatedAt" = NOW()
       WHERE "userId" = $3::uuid AND "providerId" = 'credential'`,
      [user.passwordHash, user.id, user.id]
    )

    if ((updatedAcc.rowCount ?? 0) === 0) {
      await pool.query(
        `INSERT INTO neon_auth.account ("id", "accountId", "providerId", "userId", "password", "createdAt", "updatedAt")
         VALUES ($1::uuid, $2, 'credential', $1::uuid, $3, $4, $5)
         ON CONFLICT ("id") DO UPDATE SET
           "accountId" = EXCLUDED."accountId",
           "password" = EXCLUDED."password",
           "updatedAt" = EXCLUDED."updatedAt"`,
        [user.id, user.id, user.passwordHash, user.createdAt || now, user.updatedAt || now]
      )
    }

    if (isUuid(user.schoolId)) {
      const memberRole =
        user.role === 'super_admin' ? 'owner' : user.role === 'school_admin' ? 'admin' : 'member'
      await pool.query(
        `DELETE FROM neon_auth.member WHERE "userId" = $1::uuid AND "organizationId" <> $2::uuid`,
        [user.id, user.schoolId]
      )
      const existingMember = await pool.query(
        `SELECT id FROM neon_auth.member WHERE "organizationId" = $1::uuid AND "userId" = $2::uuid LIMIT 1`,
        [user.schoolId, user.id]
      )
      if (existingMember.rows.length > 0) {
        await pool.query(
          `UPDATE neon_auth.member SET "role" = $1 WHERE id = $2::uuid`,
          [memberRole, existingMember.rows[0].id]
        )
      } else {
        await pool.query(
          `INSERT INTO neon_auth.member ("id", "organizationId", "userId", "role", "createdAt")
           SELECT $1::uuid, $2::uuid, $3::uuid, $4, NOW()
           WHERE EXISTS (SELECT 1 FROM neon_auth.organization WHERE id = $2::uuid)`,
          [crypto.randomUUID(), user.schoolId, user.id, memberRole]
        )
      }
    }
  } catch {
    // neon_auth schema may be absent in unit-test or isolated DB environments
  }
}

const NEON_FULL_SYNC_KEY = 'neon_auth_full_sync_at'
const NEON_FULL_SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000

/**
 * Idempotent startup reconciliation: mirrors public schools & users into `neon_auth`.
 * Throttled via `system_config` to at most once every 24h (unless `force` or
 * `NEON_AUTH_STARTUP_SYNC=true`) so cold starts stay sub-second with 1,000+ schools.
 */
export async function syncAllAccountsToNeonAuth(
  prisma: PrismaClient,
  pool: Pool = authPool,
  opts?: { force?: boolean }
): Promise<void> {
  if (!process.env.DATABASE_URL) return
  try {
    const forceSync = Boolean(opts?.force) || process.env.NEON_AUTH_STARTUP_SYNC === 'true'
    if (!forceSync) {
      const marker = await prisma.systemConfig?.findUnique?.({
        where: { key: NEON_FULL_SYNC_KEY },
        select: { value: true },
      }).catch(() => null)
      const lastSyncMs = Number(marker?.value || 0)
      if (lastSyncMs > 0 && Date.now() - lastSyncMs < NEON_FULL_SYNC_INTERVAL_MS) {
        return
      }
    }

    const schools = await prisma.school.findMany({
      select: { id: true, name: true, domain: true, logo: true, createdAt: true },
    })
    for (const s of schools) {
      await syncSchoolToNeonAuth(s, pool)
    }

    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        avatar: true,
        isActive: true,
        passwordHash: true,
        emailVerifiedAt: true,
        schoolId: true,
        createdAt: true,
        updatedAt: true,
      },
    })
    for (const u of users) {
      await syncUserToNeonAuth(u, pool)
    }
    await prisma.systemConfig?.upsert?.({
      where: { key: NEON_FULL_SYNC_KEY },
      create: { key: NEON_FULL_SYNC_KEY, value: String(Date.now()) },
      update: { value: String(Date.now()) },
    }).catch(() => {})
    console.log(`[neon-auth] Synchronized ${schools.length} institutions and ${users.length} accounts with neon_auth.`)
  } catch (err) {
    console.warn('[neon-auth] Background sync skipped:', err instanceof Error ? err.message : err)
  }
}

/**
 * Revoke active Better Auth sessions in `neon_auth.session` for a user.
 */
export async function revokeUserNeonAuthSessions(
  userId: string,
  exceptSessionIdOrToken?: string,
  pool: Pool = authPool
): Promise<number> {
  if (!isUuid(userId) || !process.env.DATABASE_URL) return 0
  try {
    if (exceptSessionIdOrToken) {
      const res = await pool.query(
        `DELETE FROM neon_auth.session
         WHERE "userId" = $1::uuid AND id::text <> $2 AND token <> $2`,
        [userId, exceptSessionIdOrToken]
      )
      return res.rowCount ?? 0
    }
    const res = await pool.query(`DELETE FROM neon_auth.session WHERE "userId" = $1::uuid`, [userId])
    return res.rowCount ?? 0
  } catch {
    return 0
  }
}

/**
 * Forward Set-Cookie headers from a Better Auth Response onto an Express Response.
 */
function appendBetterAuthCookies(res: Response, baResponse: globalThis.Response): void {
  const headersObj = baResponse.headers as unknown as { getSetCookie?: () => string[] }
  const setCookies =
    typeof headersObj.getSetCookie === 'function'
      ? headersObj.getSetCookie()
      : baResponse.headers.get('set-cookie')
        ? [baResponse.headers.get('set-cookie') as string]
        : []

  for (const cookieStr of setCookies) {
    if (cookieStr) {
      res.append('Set-Cookie', cookieStr)
    }
  }
}

/**
 * Issue a genuine Better Auth session stored in `neon_auth.session` and attach
 * Better Auth's signed HttpOnly session cookie onto the HTTP response.
 */
export async function issueBetterAuthSession(
  req: Request,
  res: Response,
  user: User & { school?: NeonSchoolSyncInput | null },
  plainPassword?: string
): Promise<void> {
  if (!isUuid(user.id) || !process.env.DATABASE_URL) return
  try {
    await syncUserToNeonAuth(user)

    if (plainPassword) {
      const baResponse = await auth.api.signInEmail({
        body: { email: user.email.trim().toLowerCase(), password: plainPassword, rememberMe: true },
        headers: fromNodeHeaders(req.headers),
        asResponse: true,
      })
      if (baResponse.ok) {
        appendBetterAuthCookies(res, baResponse)
        return
      }
    }

    // Fallback (e.g. passwordless email-login OTP flow): mint Better Auth session directly via internalAdapter
    const ctx = await auth.$context
    const baSession = await ctx.internalAdapter.createSession(user.id, false)
    if (baSession) {
      const signature = await makeSignature(baSession.token, ctx.secret)
      const signedCookieValue = `${baSession.token}.${signature}`
      const attrs = ctx.authCookies.sessionToken.attributes
      const isSecure = process.env.COOKIE_SECURE !== 'false'
      res.cookie(ctx.authCookies.sessionToken.name, signedCookieValue, {
        httpOnly: true,
        secure: isSecure,
        sameSite: isSecure ? 'none' : 'lax',
        path: attrs.path || '/',
        maxAge: (ctx.sessionConfig.expiresIn || 60 * 60 * 24 * 7) * 1000,
      })
    }
  } catch (err) {
    if (process.env.VITEST !== 'true') {
      console.warn('[neon-auth] Could not issue Better Auth session:', err instanceof Error ? err.message : err)
    }
  }
}

export interface SuperAdminLockoutState {
  failedAttempts: number
  lockedUntil: number
}

const memLockoutCache = new Map<string, SuperAdminLockoutState>()

export async function getSuperAdminLockout(
  prisma: PrismaClient,
  email: string
): Promise<{ locked: boolean; remainingSec: number; failedAttempts: number }> {
  const key = `sa_lockout:${email.trim().toLowerCase()}`
  let state: SuperAdminLockoutState | undefined = memLockoutCache.get(key)

  try {
    const row = await prisma.systemConfig?.findUnique?.({ where: { key } })
    if (row?.value) {
      const parsed = JSON.parse(row.value) as Partial<SuperAdminLockoutState>
      state = {
        failedAttempts: Number(parsed.failedAttempts || 0),
        lockedUntil: Number(parsed.lockedUntil || 0),
      }
      memLockoutCache.set(key, state)
    }
  } catch {
    // fallback to memory cache in minimal unit-test mocks
  }

  if (!state) {
    return { locked: false, remainingSec: 0, failedAttempts: 0 }
  }
  if (Date.now() < state.lockedUntil) {
    return {
      locked: true,
      remainingSec: Math.ceil((state.lockedUntil - Date.now()) / 1000),
      failedAttempts: state.failedAttempts,
    }
  }
  return { locked: false, remainingSec: 0, failedAttempts: state.failedAttempts }
}

export async function recordSuperAdminFailure(
  prisma: PrismaClient,
  email: string
): Promise<{ locked: boolean; remainingSec: number; remainingAttempts: number }> {
  const key = `sa_lockout:${email.trim().toLowerCase()}`
  const prev = await getSuperAdminLockout(prisma, email)
  const failedAttempts = (prev.locked ? 5 : prev.failedAttempts) + 1
  const locked = failedAttempts >= 5
  const lockedUntil = locked ? Date.now() + 15 * 60 * 1000 : 0
  const next: SuperAdminLockoutState = { failedAttempts, lockedUntil }
  memLockoutCache.set(key, next)

  try {
    await prisma.systemConfig?.upsert?.({
      where: { key },
      create: { key, value: JSON.stringify(next) },
      update: { value: JSON.stringify(next) },
    })
  } catch {
    // memory cache preserves lockout in minimal unit-test mocks
  }

  return {
    locked,
    remainingSec: locked ? 15 * 60 : 0,
    remainingAttempts: Math.max(0, 5 - failedAttempts),
  }
}

export async function clearSuperAdminLockout(
  prisma: PrismaClient,
  email: string
): Promise<void> {
  const key = `sa_lockout:${email.trim().toLowerCase()}`
  memLockoutCache.delete(key)
  try {
    await prisma.systemConfig?.deleteMany?.({ where: { key } })
  } catch {
    // ignore in minimal unit-test mocks
  }
}

/**
 * Store a single-use verification token/OTP in `neon_auth.verification` using
 * separate parameterized statements (`pg` rejects multi-statement prepared queries).
 */
export async function upsertNeonVerification(
  identifier: string,
  value: string,
  ttlMinutes = 10,
  pool: Pool = authPool
): Promise<void> {
  if (!process.env.DATABASE_URL) return
  await pool.query(`DELETE FROM neon_auth.verification WHERE identifier = $1`, [identifier])
  await pool.query(
    `INSERT INTO neon_auth.verification ("id", "identifier", "value", "expiresAt", "createdAt", "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, NOW() + ($3 * INTERVAL '1 minute'), NOW(), NOW())`,
    [identifier, value, ttlMinutes]
  )
}

/**
 * Read the latest unexpired verification value from `neon_auth.verification`.
 */
export async function getNeonVerification(
  identifier: string,
  pool: Pool = authPool
): Promise<string | null> {
  if (!process.env.DATABASE_URL) return null
  const res = await pool.query<{ value: string }>(
    `SELECT value FROM neon_auth.verification WHERE identifier = $1 AND "expiresAt" > NOW() ORDER BY "createdAt" DESC LIMIT 1`,
    [identifier]
  )
  return res.rows[0]?.value ? String(res.rows[0].value) : null
}

/**
 * Delete verification records for `identifier` from `neon_auth.verification`.
 */
export async function deleteNeonVerification(
  identifier: string,
  pool: Pool = authPool
): Promise<void> {
  if (!process.env.DATABASE_URL) return
  await pool.query(`DELETE FROM neon_auth.verification WHERE identifier = $1`, [identifier])
}

