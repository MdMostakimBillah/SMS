import type { Request } from 'express'
import type { PrismaClient, Prisma } from '@prisma/client'
import jwt from 'jsonwebtoken'
import { SESSION_COOKIE, type AuthenticatedRequest, type SessionClaims } from '../middleware/auth.js'

/**
 * Lightweight institution projection for authentication/session responses (/login, /me).
 * Explicitly omits the 18 large JSON data blobs (classesData, routinesData, feesData, etc.)
 * so morning login waves transfer ~1-2 KB instead of megabytes per user.
 */
export const SCHOOL_AUTH_SELECT = {
  id: true,
  name: true,
  nameBn: true,
  address: true,
  phone: true,
  email: true,
  logo: true,
  banner: true,
  bannerPosition: true,
  brandName: true,
  brandColor: true,
  motto: true,
  mottoBn: true,
  eiin: true,
  website: true,
  addressBn: true,
  sessions: true,
  breaks: true,
  domain: true,
  timezone: true,
  startTime: true,
  endTime: true,
  storageMode: true,
  serverUrl: true,
  folderName: true,
  status: true,
  plan: true,
  expiresAt: true,
  maxStudents: true,
  maxTeachers: true,
  paymentStatus: true,
  billingCycle: true,
  smsAllocated: true,
  smsUsed: true,
  smsBalance: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.SchoolSelect

export type SchoolAuthSummary = Prisma.SchoolGetPayload<{ select: typeof SCHOOL_AUTH_SELECT }>

/** Extract a safe trimmed string from query/body/header inputs, ignoring arrays/objects. */
export function asCleanString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.replace(/\0/g, '').trim()
  return trimmed.length > 0 ? trimmed : undefined
}

/**
 * Verify that an authenticated account is allowed to log in from the requested
 * institution login page (`/i/:slug/login`). Platform `super_admin` accounts and
 * users belonging to any other institution are rejected cleanly.
 */
export function doesUserBelongToInstitution(
  user:
    | {
        role?: string | null
        schoolId?: string | null
        school?: { id?: string | null; domain?: string | null } | null
      }
    | null
    | undefined,
  requestedInstitution?: string | null
): boolean {
  const cleanInst = asCleanString(requestedInstitution)?.toLowerCase()
  if (!cleanInst) return true
  if (!user) return false
  if (user.role === 'super_admin') return false

  const schoolId = user.school?.id?.trim().toLowerCase() || user.schoolId?.trim().toLowerCase() || ''
  const schoolDomain = user.school?.domain?.trim().toLowerCase() || ''
  return schoolDomain === cleanInst || schoolId === cleanInst
}

const SLUG_ID_CACHE_TTL_MS = 15_000
const slugToIdCache = new Map<string, { id: string; cachedUntil: number }>()

/**
 * Shared institution lookup helper.
 * Unifies resolution by query params (schoolId / slug / domain), authenticated request context,
 * or session token. Caches `slug -> primary key id` briefly in production so lookups hit PK index scans.
 */
export async function resolveTargetSchool<T extends Prisma.SchoolSelect | undefined = undefined>(
  prisma: PrismaClient,
  req: Request,
  jwtSecret: string,
  select?: T
) {
  const authReq = req as AuthenticatedRequest
  const querySchoolId = asCleanString(req.query.schoolId)
  const querySlug = asCleanString(req.query.slug) ?? asCleanString(req.query.domain)

  const targetIdentifier = querySchoolId || querySlug

  if (targetIdentifier) {
    const cacheEnabled = process.env.VITEST !== 'true' && process.env.NODE_ENV !== 'test'
    const lowerTarget = targetIdentifier.toLowerCase()
    if (cacheEnabled) {
      const hit = slugToIdCache.get(lowerTarget)
      if (hit && hit.cachedUntil > Date.now()) {
        const byPk = await prisma.school.findUnique({
          where: { id: hit.id },
          ...(select ? { select } : {}),
        })
        if (byPk) return byPk
        slugToIdCache.delete(lowerTarget)
      }
    }

    const school = await prisma.school.findFirst({
      where: {
        OR: [
          { id: targetIdentifier },
          { domain: targetIdentifier },
          ...(lowerTarget !== targetIdentifier ? [{ domain: lowerTarget }] : []),
        ],
      },
      ...(select ? { select } : {}),
    })
    if (school) {
      if (cacheEnabled && typeof (school as { id?: unknown }).id === 'string') {
        if (slugToIdCache.size >= 5000) {
          const oldest = slugToIdCache.keys().next().value
          if (oldest !== undefined) slugToIdCache.delete(oldest)
        }
        slugToIdCache.set(lowerTarget, {
          id: (school as { id: string }).id,
          cachedUntil: Date.now() + SLUG_ID_CACHE_TTL_MS,
        })
      }
      return school
    }
  }

  if (authReq.schoolId) {
    return prisma.school.findUnique({
      where: { id: authReq.schoolId },
      ...(select ? { select } : {}),
    })
  }

  const token = req.cookies?.[SESSION_COOKIE] as string | undefined
  if (token) {
    try {
      const claims = jwt.verify(token, jwtSecret) as SessionClaims
      if (claims?.jti && claims?.userId) {
        const session = await prisma.session.findUnique({
          where: { id: claims.jti },
          include: {
            user: { select: { id: true, role: true, schoolId: true, isActive: true } },
          },
        })
        if (
          session &&
          session.userId === claims.userId &&
          !session.revokedAt &&
          session.expiresAt.getTime() > Date.now() &&
          session.user?.isActive &&
          session.user.schoolId
        ) {
          return prisma.school.findUnique({
            where: { id: session.user.schoolId },
            ...(select ? { select } : {}),
          })
        }
      }
    } catch {
      /* ignore */
    }
  }

  return null
}
