import type { PrismaClient } from '@prisma/client'
import { hash } from '@node-rs/argon2'
import { syncSchoolToNeonAuth, syncUserToNeonAuth } from './neonAuthSync.js'
import { SCHOOL_AUTH_SELECT } from './resolveSchool.js'

const ARGON2_OPTIONS = {
  algorithm: 2, // Argon2id
  memoryCost: 64 * 1024,
  timeCost: 3,
  parallelism: 1,
} as const

const DB_ERROR_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017'])

/**
 * Returns true when an error indicates PostgreSQL / Neon is unreachable, sleeping,
 * timed out, or suspended rather than an application-level credential failure.
 */
export function isDatabaseConnectivityError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : ''
  if (code && DB_ERROR_CODES.has(code)) return true

  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase()
  return /can't reach database server|econnrefused|etimedout|enotfound|connection terminated|socket hang up|compute time quota|quota.*exceeded|exceeded.*quota|timed out/i.test(
    msg
  )
}

/**
 * Ensures the built-in EduTech Platform school record exists and is synced to `neon_auth`.
 */
export async function ensureSuperAdminPlatformSchool(prisma: PrismaClient) {
  try {
    const existing = await prisma.school.findFirst({
      where: { OR: [{ domain: 'edutech' }, { domain: 'main' }] },
      select: SCHOOL_AUTH_SELECT,
    })
    if (existing) {
      await syncSchoolToNeonAuth({
        id: existing.id,
        name: existing.name,
        domain: existing.domain,
        logo: existing.logo,
      })
      return existing
    }

    const createdPlatform = await prisma.school.create({
      data: {
        name: 'SOMONNOY Platform',
        nameBn: 'সমন্বয় প্ল্যাটফর্ম',
        domain: 'edutech',
        brandName: 'SOMONNOY',
        brandColor: '#6366f1',
        status: 'active',
        plan: 'enterprise',
        paymentStatus: 'paid',
        billingCycle: 'lifetime',
        motto: 'Empowering Education with Intelligent Management',
        mottoBn: 'স্মার্ট ও আধুনিক শিক্ষাব্যবস্থাপনা',
      },
      select: SCHOOL_AUTH_SELECT,
    })
    await syncSchoolToNeonAuth({
      id: createdPlatform.id,
      name: createdPlatform.name,
      domain: createdPlatform.domain,
      logo: createdPlatform.logo,
    })
    console.log('[bootstrap] Default SOMONNOY Platform account verified/created.')
    return createdPlatform
  } catch (err) {
    console.error('[bootstrap] Failed to verify SOMONNOY platform school:', err instanceof Error ? err.message : err)
    return null
  }
}

export interface EnsureSuperAdminOptions {
  /** Exit the process if no super_admin exists and SUPER_ADMIN_PASSWORD is missing/weak. */
  exitOnMissingPassword?: boolean
}

/**
 * Ensures a `super_admin` user exists in PostgreSQL and is synced to `neon_auth`.
 * Never overwrites an existing super_admin account's email or password.
 */
export async function ensureSuperAdmin(prisma: PrismaClient, options: EnsureSuperAdminOptions = {}) {
  const email = (process.env.SUPER_ADMIN_EMAIL || 'admin@edutech.local').trim().toLowerCase()
  const password = process.env.SUPER_ADMIN_PASSWORD?.trim()

  try {
    const existing = await prisma.user.findFirst({ where: { role: 'super_admin' } })
    if (existing) {
      await syncUserToNeonAuth(existing)
      return existing
    }

    // Fail closed if no super_admin exists and no strong bootstrap password is configured.
    if (!password || password.length < 12) {
      console.error(
        '[FATAL] No super admin exists and SUPER_ADMIN_PASSWORD is not set to a strong value (min 12 chars). ' +
          'Refusing to create an account with a default password. Set SUPER_ADMIN_PASSWORD and restart.'
      )
      if (options.exitOnMissingPassword) {
        process.exit(1)
      }
      return null
    }

    const platformSchool = await ensureSuperAdminPlatformSchool(prisma)
    console.log('[bootstrap] Creating default encrypted super admin account')
    const passwordHash = await hash(password, ARGON2_OPTIONS)
    const created = await prisma.user.create({
      data: {
        email,
        passwordHash,
        role: 'super_admin',
        name: 'Super Administrator',
        schoolId: platformSchool?.id ?? null,
        isActive: true,
        emailVerifiedAt: new Date(),
      },
    })
    await syncUserToNeonAuth(created)
    console.log('[bootstrap] Super admin created successfully with Argon2id encryption and synced to neon_auth.')
    return created
  } catch (err) {
    console.error('[bootstrap] Failed to verify super admin account:', err instanceof Error ? err.message : err)
    return null
  }
}
