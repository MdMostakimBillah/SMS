import type { PrismaClient, User } from '@prisma/client'
import { authPoolProxy, prismaProxy } from './dbContext'
import { asCleanString, doesUserBelongToInstitution, type SchoolAuthSummary } from './resolveSchool'

/**
 * Returns true only when running against the live runtime Prisma proxy with a configured
 * DATABASE_URL (false in Vitest unit tests that inject mock Prisma objects).
 */
export function isRuntimePrismaProxy(prisma: unknown): boolean {
  return prisma === prismaProxy && Boolean(process.env.DATABASE_URL?.trim())
}

export async function fastCheckEmailAvailable(
  email: string
): Promise<{ available: boolean; error?: string }> {
  const res = await authPoolProxy.query<{
    id: string
    role: string
    schoolId: string | null
    activeSchoolId: string | null
  }>(
    `SELECT u.id, u.role::text AS role, u.school_id AS "schoolId", s.id AS "activeSchoolId"
     FROM users u
     LEFT JOIN schools s ON s.id = u.school_id
     WHERE u.email = $1
     LIMIT 1`,
    [email]
  )
  const row = res.rows[0]
  if (!row) return { available: true }
  if (row.role === 'super_admin') {
    return { available: false, error: 'This email is reserved for system administration' }
  }
  if (row.schoolId && row.activeSchoolId) {
    return { available: false, error: 'Admin email is already registered to an institution' }
  }
  return { available: true }
}

export async function fastCheckSubdomainAvailable(slug: string): Promise<boolean> {
  const res = await authPoolProxy.query<{ id: string }>(
    `SELECT id FROM schools WHERE domain = $1 LIMIT 1`,
    [slug]
  )
  return res.rows.length === 0
}

export async function fastGetSystemConfigValue(key: string): Promise<string | null> {
  const res = await authPoolProxy.query<{ value: string }>(
    `SELECT value FROM system_config WHERE key = $1 LIMIT 1`,
    [key]
  )
  return res.rows[0]?.value ?? null
}

const SCHOOL_JOIN_COLUMNS = `
  s.id AS "s_id",
  s.name AS "s_name",
  s.name_bn AS "s_nameBn",
  s.address AS "s_address",
  s.phone AS "s_phone",
  s.email AS "s_email",
  s.logo AS "s_logo",
  s.banner AS "s_banner",
  s.banner_position AS "s_bannerPosition",
  s.brand_name AS "s_brandName",
  s.brand_color AS "s_brandColor",
  s.motto AS "s_motto",
  s.motto_bn AS "s_mottoBn",
  s.eiin AS "s_eiin",
  s.website AS "s_website",
  s.address_bn AS "s_addressBn",
  s.sessions AS "s_sessions",
  s.breaks AS "s_breaks",
  s.domain AS "s_domain",
  s.timezone AS "s_timezone",
  s.start_time AS "s_startTime",
  s.end_time AS "s_endTime",
  s.storage_mode AS "s_storageMode",
  s.server_url AS "s_serverUrl",
  s.folder_name AS "s_folderName",
  s.status AS "s_status",
  s.plan AS "s_plan",
  s.expires_at AS "s_expiresAt",
  s.max_students AS "s_maxStudents",
  s.max_teachers AS "s_maxTeachers",
  s.payment_status AS "s_paymentStatus",
  s.billing_cycle AS "s_billingCycle",
  s.sms_allocated AS "s_smsAllocated",
  s.sms_used AS "s_smsUsed",
  s.sms_balance AS "s_smsBalance",
  s.created_at AS "s_createdAt",
  s.updated_at AS "s_updatedAt"
`

function mapSchoolFromJoinedRow(row: Record<string, any>): SchoolAuthSummary | null {
  if (!row.s_id) return null
  return {
    id: row.s_id,
    name: row.s_name,
    nameBn: row.s_nameBn ?? null,
    address: row.s_address ?? null,
    phone: row.s_phone ?? null,
    email: row.s_email ?? null,
    logo: row.s_logo ?? null,
    banner: row.s_banner ?? null,
    bannerPosition: row.s_bannerPosition ?? null,
    brandName: row.s_brandName ?? null,
    brandColor: row.s_brandColor ?? null,
    motto: row.s_motto ?? null,
    mottoBn: row.s_mottoBn ?? null,
    eiin: row.s_eiin ?? null,
    website: row.s_website ?? null,
    addressBn: row.s_addressBn ?? null,
    sessions: row.s_sessions ?? null,
    breaks: row.s_breaks ?? null,
    domain: row.s_domain ?? null,
    timezone: row.s_timezone ?? 'Asia/Dhaka',
    startTime: row.s_startTime ?? '07:30',
    endTime: row.s_endTime ?? '14:30',
    storageMode: row.s_storageMode ?? null,
    serverUrl: row.s_serverUrl ?? null,
    folderName: row.s_folderName ?? null,
    status: row.s_status ?? 'active',
    plan: row.s_plan ?? 'basic',
    expiresAt: row.s_expiresAt ? new Date(row.s_expiresAt) : null,
    maxStudents: Number(row.s_maxStudents ?? 500),
    maxTeachers: Number(row.s_maxTeachers ?? 50),
    paymentStatus: row.s_paymentStatus ?? 'paid',
    billingCycle: row.s_billingCycle ?? 'monthly',
    smsAllocated: Number(row.s_smsAllocated ?? 0),
    smsUsed: Number(row.s_smsUsed ?? 0),
    smsBalance: Number(row.s_smsBalance ?? 0),
    createdAt: new Date(row.s_createdAt),
    updatedAt: new Date(row.s_updatedAt),
  }
}

export async function fastFindUserWithSchoolByWhere(
  column: 'email' | 'id',
  value: string
): Promise<(User & { school: SchoolAuthSummary | null }) | null> {
  const res = await authPoolProxy.query<Record<string, any>>(
    `SELECT
       u.id,
       u.email,
       u.password_hash AS "passwordHash",
       u.email_verified_at AS "emailVerifiedAt",
       u.name,
       u.role::text AS role,
       u.school_id AS "schoolId",
       u.is_active AS "isActive",
       u.avatar,
       u.theme,
       u.theme_updated_at AS "themeUpdatedAt",
       u.created_at AS "createdAt",
       u.updated_at AS "updatedAt",
       ${SCHOOL_JOIN_COLUMNS}
     FROM users u
     LEFT JOIN schools s ON s.id = u.school_id
     WHERE u.${column} = $1
     LIMIT 1`,
    [value]
  )
  const row = res.rows[0]
  if (!row) return null
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.passwordHash,
    emailVerifiedAt: row.emailVerifiedAt ? new Date(row.emailVerifiedAt) : null,
    name: row.name ?? null,
    role: row.role,
    schoolId: row.schoolId ?? null,
    isActive: Boolean(row.isActive),
    avatar: row.avatar ?? null,
    theme: row.theme ?? null,
    themeUpdatedAt: Number(row.themeUpdatedAt ?? 0),
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
    school: mapSchoolFromJoinedRow(row),
  }
}

export async function fastFindLoginUser(
  rawIdentifier: string,
  institutionSlug?: string
): Promise<(User & { school: SchoolAuthSummary | null }) | null> {
  const clean = typeof rawIdentifier === 'string' ? rawIdentifier.replace(/\0/g, '').trim() : ''
  const cleanLower = clean.toLowerCase()
  const cleanInst = asCleanString(institutionSlug)
  if (!cleanLower) return null

  const directUser = await fastFindUserWithSchoolByWhere('email', cleanLower)
  if (directUser && (!cleanInst || doesUserBelongToInstitution(directUser, cleanInst))) {
    return directUser
  }
  return null
}

export async function fastCreateSession(jti: string, userId: string, expiresAt: Date): Promise<void> {
  await authPoolProxy.query(
    `INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, $3)`,
    [jti, userId, expiresAt]
  )
}

export async function fastPruneExpiredSessions(): Promise<void> {
  await authPoolProxy.query(`DELETE FROM sessions WHERE expires_at < NOW()`)
}

export async function fastResolveSessionByJti(jti: string): Promise<{
  userId: string
  revokedAt: Date | null
  expiresAt: Date
  user: {
    id: string
    email: string
    role: string
    schoolId: string | null
    isActive: boolean
  }
} | null> {
  const res = await authPoolProxy.query<{
    userId: string
    revokedAt: string | Date | null
    expiresAt: string | Date
    email: string
    role: string
    schoolId: string | null
    isActive: boolean
  }>(
    `SELECT s.user_id AS "userId",
            s.revoked_at AS "revokedAt",
            s.expires_at AS "expiresAt",
            u.email,
            u.role::text AS role,
            u.school_id AS "schoolId",
            u.is_active AS "isActive"
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.id = $1
     LIMIT 1`,
    [jti]
  )
  const row = res.rows[0]
  if (!row) return null
  return {
    userId: row.userId,
    revokedAt: row.revokedAt ? new Date(row.revokedAt) : null,
    expiresAt: new Date(row.expiresAt),
    user: {
      id: row.userId,
      email: row.email,
      role: row.role,
      schoolId: row.schoolId ?? null,
      isActive: Boolean(row.isActive),
    },
  }
}

export async function fastResolveSchoolIdByHeader(identifier: string): Promise<string | null> {
  const res = await authPoolProxy.query<{ id: string }>(
    `SELECT id FROM schools WHERE id = $1 OR domain = $1 LIMIT 1`,
    [identifier]
  )
  return res.rows[0]?.id ?? null
}

export async function fastResolvePlatformSchoolId(): Promise<string | null> {
  const res = await authPoolProxy.query<{ id: string }>(
    `SELECT id FROM schools WHERE domain IN ('edutech', 'main') LIMIT 1`
  )
  return res.rows[0]?.id ?? null
}

export async function fastEnrichSchoolAuthSummary(school: any): Promise<void> {
  if (!school?.id) return
  const [usageRes, sessionRes] = await Promise.all([
    authPoolProxy
      .query<{ sizeBytes: string; mediaCount: number }>(
        `SELECT COALESCE(SUM(size_bytes), 0)::bigint AS "sizeBytes", COUNT(*)::int AS "mediaCount"
         FROM media_objects
         WHERE school_id = $1 AND deleted_at IS NULL`,
        [school.id]
      )
      .catch(() => null),
    authPoolProxy
      .query<{ currentSession: string | null }>(
        `SELECT classes_data::jsonb->>'currentSession' AS "currentSession"
         FROM schools WHERE id = $1 LIMIT 1`,
        [school.id]
      )
      .catch(() => null),
  ])
  school.storageBytes = Number(usageRes?.rows[0]?.sizeBytes || 0)
  school.mediaCount = Number(usageRes?.rows[0]?.mediaCount || 0)
  const cs = sessionRes?.rows[0]?.currentSession
  if (typeof cs === 'string' && cs.trim()) {
    school.currentSession = cs.trim()
  }
}

export async function fastResolvePublicSchool(slug: string): Promise<Record<string, any> | null> {
  const schoolRes = await authPoolProxy.query<Record<string, any>>(
    `SELECT id, name, name_bn AS "nameBn", brand_name AS "brandName", brand_color AS "brandColor",
            logo, banner, banner_position AS "bannerPosition", motto, motto_bn AS "mottoBn",
            eiin, website, phone, email, address, address_bn AS "addressBn",
            sessions, breaks, classes_data AS "classesData", routines_data AS "routinesData",
            bookmarks_data AS "bookmarksData", domain, start_time AS "startTime", end_time AS "endTime",
            status, plan, expires_at AS "expiresAt", created_at AS "createdAt", updated_at AS "updatedAt"
     FROM schools
     WHERE domain = $1 OR id = $1
     LIMIT 1`,
    [slug]
  )
  const school = schoolRes.rows[0]
  if (!school) return null
  const subjRes = await authPoolProxy
    .query<{ id: string; name: string; nameBn: string | null }>(
      `SELECT id, name, name_bn AS "nameBn" FROM subjects WHERE school_id = $1`,
      [school.id]
    )
    .catch(() => ({ rows: [] }))
  return {
    ...school,
    subjects: subjRes.rows,
  }
}

export async function fastUpdateUserPasswordHash(userId: string, passwordHash: string): Promise<void> {
  await authPoolProxy.query(
    `UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`,
    [passwordHash, userId]
  )
}

export type FastPrismaCompatible = PrismaClient
