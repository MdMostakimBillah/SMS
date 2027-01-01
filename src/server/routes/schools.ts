import { Router, type AppRequest as Request, type AppResponse as Response } from "../webRouter"
import { z } from 'zod'
import type { PrismaClient } from '@prisma/client'
import { requireAuth, optionalAuth, type AuthenticatedRequest } from '../middleware/auth'
import { requireRole } from '../middleware/rbac'
import type { MediaStorage } from '../storage'
import { uploadBase64Media, deletePreviousMedia, MediaUploadError } from '../lib/media-helper'
import { audit } from '../audit'
import { authPoolProxy as authPool } from '../lib/dbContext'
import { syncSchoolToNeonAuth } from '../lib/neonAuthSync'
import { isDatabaseConnectivityError } from '../lib/ensureSuperAdmin'
import {
  fastCheckSubdomainAvailable,
  fastGetSystemConfigValue,
  fastResolvePublicSchool,
  isRuntimePrismaProxy,
} from '../lib/fastAuthQueries'

const updateBookmarksSchema = z.object({
  bookmarks: z.array(z.string().trim().min(1).max(300)).max(300),
  updatedAt: z.number().finite().nonnegative().optional(),
})

interface StoredUserBookmarks {
  bookmarks: string[]
  updatedAt: number
}

interface SchoolBookmarksData {
  byUser?: Record<string, StoredUserBookmarks>
  updatedAt?: number
}

function sanitizeBookmarkPaths(paths: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of paths) {
    const trimmed = raw.trim()
    if (!trimmed.startsWith('/')) continue
    if (trimmed.length > 300) continue
    const normalized = trimmed.length > 1 && trimmed.endsWith('/') && !trimmed.includes('?')
      ? trimmed.slice(0, -1)
      : trimmed
    if (!seen.has(normalized)) {
      seen.add(normalized)
      result.push(normalized)
    }
  }
  return result
}

function parseBookmarksPayload(raw: string | null | undefined): SchoolBookmarksData {
  if (!raw) return { byUser: {} }
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return {
        byUser: parsed.byUser && typeof parsed.byUser === 'object' ? parsed.byUser : {},
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : undefined,
      }
    }
  } catch {
    /* ignore malformed JSON */
  }
  return { byUser: {} }
}

export function schoolRouter(prisma: PrismaClient, jwtSecret: string, storage?: MediaStorage | null) {
  const router = Router()

  async function resolveSchool(rawSlug: string | string[] | undefined) {
    if (!rawSlug) return null
    const str = Array.isArray(rawSlug) ? rawSlug[0] : rawSlug
    if (typeof str !== 'string') return null
    const slug = str.trim().toLowerCase()
    if (!slug) return null

    return prisma.school.findFirst({
      where: {
        OR: [{ domain: slug }, { id: slug }],
      },
      select: {
        id: true,
        name: true,
        nameBn: true,
        brandName: true,
        brandColor: true,
        logo: true,
        banner: true,
        bannerPosition: true,
        motto: true,
        mottoBn: true,
        eiin: true,
        website: true,
        phone: true,
        email: true,
        address: true,
        addressBn: true,
        sessions: true,
        breaks: true,
        classesData: true,
        routinesData: true,
        bookmarksData: true,
        domain: true,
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
        createdAt: true,
        updatedAt: true,
        subjects: {
          select: { id: true, name: true, nameBn: true },
        },
      },
    })
  }

  async function resolvePublicSchool(rawSlug: string | string[] | undefined) {
    if (!rawSlug) return null
    const str = Array.isArray(rawSlug) ? rawSlug[0] : rawSlug
    if (typeof str !== 'string') return null
    const slug = str.trim().toLowerCase()
    if (!slug) return null

    return prisma.school.findFirst({
      where: {
        OR: [{ domain: slug }, { id: slug }],
      },
      select: {
        id: true,
        name: true,
        nameBn: true,
        brandName: true,
        brandColor: true,
        logo: true,
        banner: true,
        bannerPosition: true,
        motto: true,
        mottoBn: true,
        eiin: true,
        website: true,
        phone: true,
        email: true,
        address: true,
        addressBn: true,
        sessions: true,
        breaks: true,
        classesData: true,
        routinesData: true,
        bookmarksData: true,
        domain: true,
        startTime: true,
        endTime: true,
        status: true,
        plan: true,
        expiresAt: true,
        createdAt: true,
        updatedAt: true,
        subjects: {
          select: { id: true, name: true, nameBn: true },
        },
      },
    })
  }

  function formatSchoolResponse(school: any) {
    return {
      school,
      ...school,
      slug: school.domain,
    }
  }

  /**
   * Public school metadata lookup by domain / slug.
   * Exposes public branding and contact info; omits internal storage/billing data.
   * Matches /public/:slug
   */
  router.get('/public/:slug', async (req: Request, res: Response) => {
    try {
      const rawSlug = req.params.slug
      const str = Array.isArray(rawSlug) ? rawSlug[0] : rawSlug
      const slug = typeof str === 'string' ? str.trim().toLowerCase() : ''
      const school =
        slug && isRuntimePrismaProxy(prisma)
          ? await fastResolvePublicSchool(slug)
          : await resolvePublicSchool(req.params.slug)
      if (!school) {
        return res.status(404).json({ error: 'Institution not found', school: null })
      }
      res.json(formatSchoolResponse(school))
    } catch (err) {
      console.error('[schools] public get failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /**
   * Check if a subdomain / slug is available in the database.
   */
  router.get('/check-subdomain/:slug', async (req: Request, res: Response) => {
    try {
      const rawSlug = req.params.slug
      const str = Array.isArray(rawSlug) ? rawSlug[0] : rawSlug
      const slug = (str || '').trim().toLowerCase()
      if (!slug || slug.length < 2) {
        return res.status(400).json({ available: false, error: 'Subdomain must be at least 2 characters' })
      }
      const available = isRuntimePrismaProxy(prisma)
        ? await fastCheckSubdomainAvailable(slug)
        : !(await prisma.school.findFirst({ where: { domain: slug }, select: { id: true } }))
      res.json({ available })
    } catch (err) {
      console.error('[schools] check-subdomain failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ available: false, error: 'Internal server error' })
    }
  })

  /**
   * Public SaaS packages catalog stored in PostgreSQL SystemConfig.
   * Returns { packages: null } when untouched so clients fall back cleanly to defaults.
   */
  router.get('/packages', async (_req: Request, res: Response) => {
    try {
      const rawVal = isRuntimePrismaProxy(prisma)
        ? await fastGetSystemConfigValue('system_packages')
        : (await prisma.systemConfig.findUnique({ where: { key: 'system_packages' } }))?.value ?? null
      if (!rawVal) {
        return res.json({ packages: null })
      }
      const parsed = JSON.parse(rawVal)
      res.json({ packages: Array.isArray(parsed) ? parsed : null })
    } catch (err) {
      if (isDatabaseConnectivityError(err)) {
        console.warn('[schools] get packages DB unreachable, falling back to default catalog')
        return res.json({ packages: null })
      }
      console.error('[schools] get packages failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /**
   * Update platform packages catalog (Super Admin only).
   */
  router.put('/packages', requireAuth(prisma, jwtSecret), requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const packageSchema = z.object({
        id: z.string().optional(),
        name: z.string().min(1).max(120),
        nameBn: z.string().max(120).optional().default(''),
        description: z.string().max(1000).optional(),
        descriptionBn: z.string().max(1000).optional(),
        hostingType: z.enum(['all', 'cloud', 'system_only', 'local_pc', 'personal_vps']).optional(),
        maxStudents: z.number().int().min(0),
        maxTeachers: z.number().int().min(0),
        maxClasses: z.number().int().min(0),
        pricePerStudent: z.number().min(0),
        price: z.number().min(0),
        duration: z.number().int().min(0),
        features: z.array(z.string()).optional(),
        featuresBn: z.array(z.string()).optional(),
        isPopular: z.boolean().optional(),
        isActive: z.boolean().optional(),
        isDefaultSystemUse: z.boolean().optional(),
        isDefaultCloud: z.boolean().optional(),
      })
      const parsed = z.object({ packages: z.array(packageSchema).min(1).max(50) }).safeParse(req.body)
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid packages payload', details: parsed.error.issues })
      }
      await prisma.systemConfig.upsert({
        where: { key: 'system_packages' },
        create: { key: 'system_packages', value: JSON.stringify(parsed.data.packages) },
        update: { value: JSON.stringify(parsed.data.packages) },
      })
      audit({
        action: 'super_admin.packages.update',
        actorId: req.userId,
        actorRole: req.userRole,
        outcome: 'success',
        detail: { count: parsed.data.packages.length },
      })
      res.json({ success: true, packages: parsed.data.packages })
    } catch (err) {
      console.error('[schools] save packages failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /**
   * List all schools in the system.
   * Accessible exclusively by Super Admin with authentication.
   */
  router.get('/', requireAuth(prisma, jwtSecret), requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const schools = await prisma.school.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          nameBn: true,
          brandName: true,
          brandColor: true,
          logo: true,
          banner: true,
          bannerPosition: true,
          motto: true,
          mottoBn: true,
          eiin: true,
          website: true,
          phone: true,
          email: true,
          address: true,
          addressBn: true,
          sessions: true,
          breaks: true,
          domain: true,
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
          createdAt: true,
          updatedAt: true,
          _count: {
            select: {
              users: true,
              teachers: true,
              students: true,
            },
          },
        },
      })

      // Aggregate media storage usage per school
      const storageUsage = await prisma.mediaObject.groupBy({
        by: ['schoolId'],
        _sum: {
          sizeBytes: true,
        },
        _count: {
          id: true,
        },
        where: {
          deletedAt: null,
        },
      }).catch(() => [])

      const storageMap = new Map<string, { bytes: number; count: number }>()
      for (const item of storageUsage) {
        if (item.schoolId) {
          storageMap.set(item.schoolId, {
            bytes: item._sum?.sizeBytes || 0,
            count: item._count?.id || 0,
          })
        }
      }

      const schoolsWithStorage = schools.map((s) => {
        const usage = storageMap.get(s.id) || { bytes: 0, count: 0 }
        return {
          ...s,
          storageBytes: usage.bytes,
          mediaCount: usage.count,
        }
      })

      res.json(schoolsWithStorage)
    } catch (err) {
      console.error('[schools] list failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /**
   * Read per-user navigation bookmarks persisted in the institution database.
   * Allows any authenticated member of the institution or Super Admin.
   */
  router.get('/:slug/bookmarks', requireAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawSlug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug
      const rawTrimmed = (rawSlug || '').trim()
      const slug = rawTrimmed.toLowerCase()
      if (!slug) {
        return res.status(400).json({ error: 'School slug or id is required' })
      }
      if (!req.userId) {
        return res.status(401).json({ error: 'Authentication required' })
      }

      const isSuper = req.userRole === 'super_admin'
      const slugFilters =
        rawTrimmed && rawTrimmed !== slug
          ? [{ domain: slug }, { id: slug }, { domain: rawTrimmed }, { id: rawTrimmed }]
          : [{ domain: slug }, { id: slug }]
      let school = await prisma.school.findFirst({
        where: { OR: slugFilters },
        select: { id: true, domain: true, bookmarksData: true },
      })

      // Platform super admin fallback when system account row uses alternate slug
      if (!school && isSuper && (slug === 'edutech' || slug === 'main' || slug === 'super-admin')) {
        school = await prisma.school.findFirst({
          where: { domain: { in: ['edutech', 'main'] } },
          select: { id: true, domain: true, bookmarksData: true },
        })
      }

      const userKey = req.userId

      if (!school) {
        if (isSuper) {
          const cfg = await prisma.systemConfig.findUnique({ where: { key: 'super_admin_bookmarks' } }).catch(() => null)
          const parsed = parseBookmarksPayload(cfg?.value)
          const entry = parsed.byUser?.[userKey] || { bookmarks: [], updatedAt: 0 }
          return res.json({
            bookmarks: sanitizeBookmarkPaths(Array.isArray(entry.bookmarks) ? entry.bookmarks : []),
            updatedAt: entry.updatedAt || 0,
            schoolId: null,
            schoolSlug: slug,
          })
        }
        return res.status(404).json({ error: 'Institution not found' })
      }

      if (!isSuper && req.schoolId !== school.id) {
        return res.status(403).json({ error: 'Not authorized to access this institution bookmarks' })
      }

      const parsed = parseBookmarksPayload(school.bookmarksData)
      const entry = parsed.byUser?.[userKey] || { bookmarks: [], updatedAt: 0 }

      res.json({
        bookmarks: sanitizeBookmarkPaths(Array.isArray(entry.bookmarks) ? entry.bookmarks : []),
        updatedAt: entry.updatedAt || 0,
        schoolId: school.id,
        schoolSlug: school.domain || school.id,
      })
    } catch (err) {
      console.error('[schools] get bookmarks failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /**
   * Save per-user navigation bookmarks to the institution database.
   * Allows any authenticated member of the institution or Super Admin.
   */
  router.put('/:slug/bookmarks', requireAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawSlug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug
      const rawTrimmed = (rawSlug || '').trim()
      const slug = rawTrimmed.toLowerCase()
      if (!slug) {
        return res.status(400).json({ error: 'School slug or id is required' })
      }
      if (!req.userId) {
        return res.status(401).json({ error: 'Authentication required' })
      }

      const parsedBody = updateBookmarksSchema.safeParse(req.body)
      if (!parsedBody.success) {
        return res.status(400).json({ error: 'Invalid bookmarks payload', details: parsedBody.error.issues })
      }

      const cleanBookmarks = sanitizeBookmarkPaths(parsedBody.data.bookmarks)
      const updatedAt = parsedBody.data.updatedAt ?? Date.now()
      const userKey = req.userId
      const isSuper = req.userRole === 'super_admin'

      const slugFilters =
        rawTrimmed && rawTrimmed !== slug
          ? [{ domain: slug }, { id: slug }, { domain: rawTrimmed }, { id: rawTrimmed }]
          : [{ domain: slug }, { id: slug }]
      let school = await prisma.school.findFirst({
        where: { OR: slugFilters },
        select: { id: true, domain: true, bookmarksData: true },
      })

      if (!school && isSuper && (slug === 'edutech' || slug === 'main' || slug === 'super-admin')) {
        school = await prisma.school.findFirst({
          where: { domain: { in: ['edutech', 'main'] } },
          select: { id: true, domain: true, bookmarksData: true },
        })
      }

      if (!school) {
        if (isSuper) {
          const cfg = await prisma.systemConfig.findUnique({ where: { key: 'super_admin_bookmarks' } }).catch(() => null)
          const existing = parseBookmarksPayload(cfg?.value)
          const currentEntry = existing.byUser?.[userKey]
          if (
            parsedBody.data.updatedAt !== undefined &&
            currentEntry &&
            typeof currentEntry.updatedAt === 'number' &&
            currentEntry.updatedAt > updatedAt
          ) {
            return res.json({
              success: true,
              bookmarks: sanitizeBookmarkPaths(Array.isArray(currentEntry.bookmarks) ? currentEntry.bookmarks : []),
              updatedAt: currentEntry.updatedAt,
            })
          }
          const nextPayload: SchoolBookmarksData = {
            byUser: {
              ...(existing.byUser || {}),
              [userKey]: { bookmarks: cleanBookmarks, updatedAt },
            },
            updatedAt: Math.max(existing.updatedAt || 0, updatedAt),
          }
          await prisma.systemConfig.upsert({
            where: { key: 'super_admin_bookmarks' },
            create: { key: 'super_admin_bookmarks', value: JSON.stringify(nextPayload) },
            update: { value: JSON.stringify(nextPayload) },
          })
          return res.json({ success: true, bookmarks: cleanBookmarks, updatedAt })
        }
        return res.status(404).json({ error: 'Institution not found' })
      }

      if (!isSuper && req.schoolId !== school.id) {
        return res.status(403).json({ error: 'Not authorized to update this institution bookmarks' })
      }

      const existing = parseBookmarksPayload(school.bookmarksData)
      const currentEntry = existing.byUser?.[userKey]
      if (
        parsedBody.data.updatedAt !== undefined &&
        currentEntry &&
        typeof currentEntry.updatedAt === 'number' &&
        currentEntry.updatedAt > updatedAt
      ) {
        return res.json({
          success: true,
          bookmarks: sanitizeBookmarkPaths(Array.isArray(currentEntry.bookmarks) ? currentEntry.bookmarks : []),
          updatedAt: currentEntry.updatedAt,
          schoolId: school.id,
          schoolSlug: school.domain || school.id,
        })
      }

      const nextPayload: SchoolBookmarksData = {
        byUser: {
          ...(existing.byUser || {}),
          [userKey]: { bookmarks: cleanBookmarks, updatedAt },
        },
        updatedAt: Math.max(existing.updatedAt || 0, updatedAt),
      }

      await prisma.school.update({
        where: { id: school.id },
        data: { bookmarksData: JSON.stringify(nextPayload) },
      })

      res.json({
        success: true,
        bookmarks: cleanBookmarks,
        updatedAt,
        schoolId: school.id,
        schoolSlug: school.domain || school.id,
      })
    } catch (err) {
      console.error('[schools] save bookmarks failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  const permissionConfigKey = (schoolId: string) => `school_permissions_${schoolId}`

  const sanitizePermissionsPayload = (raw: unknown): { roles: any[]; staffPermissions: any[]; updatedAt: number } => {
    const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
    const roles = Array.isArray(obj.roles) ? obj.roles : []
    const staffPermissions = Array.isArray(obj.staffPermissions)
      ? obj.staffPermissions
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((member) => {
            const { defaultPassword: _omitted, ...safeMember } = member
            return safeMember
          })
      : []
    const updatedAt = typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : 0
    return { roles, staffPermissions, updatedAt }
  }

  /**
   * Read school-wide RBAC roles and staff assignments.
   * Allows any authenticated member of the institution (so logged-in teachers/staff
   * receive their assigned role & permissions across browsers/devices) or Super Admin.
   */
  router.get('/:slug/permissions', requireAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawSlug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug
      const rawTrimmed = (rawSlug || '').trim()
      const slug = rawTrimmed.toLowerCase()
      if (!slug) {
        return res.status(400).json({ error: 'School slug or id is required' })
      }
      if (!req.userId) {
        return res.status(401).json({ error: 'Authentication required' })
      }

      const slugFilters =
        rawTrimmed && rawTrimmed !== slug
          ? [{ domain: slug }, { id: slug }, { domain: rawTrimmed }, { id: rawTrimmed }]
          : [{ domain: slug }, { id: slug }]
      const school = await prisma.school.findFirst({
        where: { OR: slugFilters },
        select: { id: true, domain: true },
      })
      if (!school) {
        return res.status(404).json({ error: 'Institution not found' })
      }

      const isSuper = req.userRole === 'super_admin'
      if (!isSuper && req.schoolId !== school.id) {
        return res.status(403).json({ error: 'Not authorized to access this institution permissions' })
      }

      const cfg = await prisma.systemConfig.findUnique({ where: { key: permissionConfigKey(school.id) } }).catch(() => null)
      let parsedPayload: unknown = null
      if (cfg?.value) {
        try {
          parsedPayload = JSON.parse(cfg.value)
        } catch {
          parsedPayload = null
        }
      }
      const clean = sanitizePermissionsPayload(parsedPayload)
      res.json({
        ...clean,
        schoolId: school.id,
        schoolSlug: school.domain || school.id,
      })
    } catch (err) {
      console.error('[schools] get permissions failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /**
   * Persist school-wide RBAC roles and staff assignments.
   * Restricted to school_admin, hr_admin, and super_admin.
   */
  router.put('/:slug/permissions', requireAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawSlug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug
      const rawTrimmed = (rawSlug || '').trim()
      const slug = rawTrimmed.toLowerCase()
      if (!slug) {
        return res.status(400).json({ error: 'School slug or id is required' })
      }
      if (!req.userId) {
        return res.status(401).json({ error: 'Authentication required' })
      }
      if (!['school_admin', 'hr_admin', 'super_admin'].includes(req.userRole || '')) {
        return res.status(403).json({ error: 'Not authorized to update permissions' })
      }

      const slugFilters =
        rawTrimmed && rawTrimmed !== slug
          ? [{ domain: slug }, { id: slug }, { domain: rawTrimmed }, { id: rawTrimmed }]
          : [{ domain: slug }, { id: slug }]
      const school = await prisma.school.findFirst({
        where: { OR: slugFilters },
        select: { id: true, domain: true },
      })
      if (!school) {
        return res.status(404).json({ error: 'Institution not found' })
      }

      const isSuper = req.userRole === 'super_admin'
      if (!isSuper && req.schoolId !== school.id) {
        return res.status(403).json({ error: 'Not authorized to update this institution permissions' })
      }

      const bodySchema = z.object({
        roles: z.array(z.any()),
        staffPermissions: z.array(z.any()),
        updatedAt: z.number().optional(),
      })
      const parsedBody = bodySchema.safeParse(req.body)
      if (!parsedBody.success) {
        return res.status(400).json({ error: 'Invalid permissions payload', details: parsedBody.error.issues })
      }

      const nextUpdatedAt = parsedBody.data.updatedAt ?? Date.now()
      const cleanNext = sanitizePermissionsPayload({
        roles: parsedBody.data.roles,
        staffPermissions: parsedBody.data.staffPermissions,
        updatedAt: nextUpdatedAt,
      })

      const cfgKey = permissionConfigKey(school.id)
      const existingCfg = await prisma.systemConfig.findUnique({ where: { key: cfgKey } }).catch(() => null)
      if (existingCfg?.value && parsedBody.data.updatedAt !== undefined) {
        try {
          const existingClean = sanitizePermissionsPayload(JSON.parse(existingCfg.value))
          if (existingClean.updatedAt > nextUpdatedAt) {
            return res.json({
              success: true,
              ...existingClean,
              schoolId: school.id,
              schoolSlug: school.domain || school.id,
            })
          }
        } catch {
          /* overwrite malformed payload */
        }
      }

      await prisma.systemConfig.upsert({
        where: { key: cfgKey },
        create: { key: cfgKey, value: JSON.stringify(cleanNext) },
        update: { value: JSON.stringify(cleanNext) },
      })

      res.json({
        success: true,
        ...cleanNext,
        schoolId: school.id,
        schoolSlug: school.domain || school.id,
      })
    } catch (err) {
      console.error('[schools] save permissions failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /** Tenant-scoped Todos persistence in SystemConfig (`school_todos_<schoolId>`). */
  router.get('/:slug/todos', requireAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const slug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug
      const school = await prisma.school.findFirst({
        where: { OR: [{ id: slug }, { domain: slug }] },
        select: { id: true, storageMode: true },
      })
      if (!school) return res.status(404).json({ error: 'Institution not found' })
      if (req.userRole !== 'super_admin' && req.schoolId !== school.id) {
        return res.status(403).json({ error: 'Forbidden' })
      }
      if (school.storageMode === 'local_computer') {
        return res.json({ storageMode: 'local_computer', todos: [] })
      }
      const cfg = await prisma.systemConfig.findUnique({ where: { key: `school_todos_${school.id}` } })
      const todos = cfg?.value ? JSON.parse(cfg.value) : []
      res.json({ todos: Array.isArray(todos) ? todos : [] })
    } catch (err) {
      console.error('[schools] get todos failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  router.put('/:slug/todos', requireAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const slug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug
      const school = await prisma.school.findFirst({
        where: { OR: [{ id: slug }, { domain: slug }] },
        select: { id: true, storageMode: true },
      })
      if (!school) return res.status(404).json({ error: 'Institution not found' })
      if (req.userRole !== 'super_admin' && req.schoolId !== school.id) {
        return res.status(403).json({ error: 'Forbidden' })
      }
      if (school.storageMode === 'local_computer') {
        return res.json({ success: true, storageMode: 'local_computer', todos: [] })
      }
      const todos = Array.isArray(req.body?.todos) ? req.body.todos.slice(0, 2000) : []
      const cfgKey = `school_todos_${school.id}`
      await prisma.systemConfig.upsert({
        where: { key: cfgKey },
        create: { key: cfgKey, value: JSON.stringify(todos) },
        update: { value: JSON.stringify(todos) },
      })
      res.json({ success: true, todos })
    } catch (err) {
      console.error('[schools] save todos failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /** Tenant-scoped Messages persistence in SystemConfig (`school_messages_<schoolId>`). */
  router.get('/:slug/messages', requireAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const slug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug
      const school = await prisma.school.findFirst({
        where: { OR: [{ id: slug }, { domain: slug }] },
        select: { id: true, storageMode: true },
      })
      if (!school) return res.status(404).json({ error: 'Institution not found' })
      if (req.userRole !== 'super_admin' && req.schoolId !== school.id) {
        return res.status(403).json({ error: 'Forbidden' })
      }
      if (school.storageMode === 'local_computer') {
        return res.json({ storageMode: 'local_computer', messages: [] })
      }
      const cfg = await prisma.systemConfig.findUnique({ where: { key: `school_messages_${school.id}` } })
      const messages = cfg?.value ? JSON.parse(cfg.value) : []
      res.json({ messages: Array.isArray(messages) ? messages : [] })
    } catch (err) {
      console.error('[schools] get messages failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  router.put('/:slug/messages', requireAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const slug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug
      const school = await prisma.school.findFirst({
        where: { OR: [{ id: slug }, { domain: slug }] },
        select: { id: true, storageMode: true },
      })
      if (!school) return res.status(404).json({ error: 'Institution not found' })
      if (req.userRole !== 'super_admin' && req.schoolId !== school.id) {
        return res.status(403).json({ error: 'Forbidden' })
      }
      if (school.storageMode === 'local_computer') {
        return res.json({ success: true, storageMode: 'local_computer', messages: [] })
      }
      const messages = Array.isArray(req.body?.messages) ? req.body.messages.slice(0, 5000) : []
      const cfgKey = `school_messages_${school.id}`
      await prisma.systemConfig.upsert({
        where: { key: cfgKey },
        create: { key: cfgKey, value: JSON.stringify(messages) },
        update: { value: JSON.stringify(messages) },
      })
      res.json({ success: true, messages })
    } catch (err) {
      console.error('[schools] save messages failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /**
   * School lookup by domain / slug / id.
   * Matches /:slug
   *
   * Full internal metadata (storage mode, server URL, billing/plan details,
   * media usage) is only returned to the school's own members or a
   * super_admin. Everyone else (anonymous or another tenant) receives the
   * same sanitized public view as /public/:slug.
   */
  router.get('/:slug', optionalAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawSlug = req.params.slug
      if (rawSlug === 'public') {
        return res.status(400).json({ error: 'Slug is required' })
      }

      const isSuper = req.userRole === 'super_admin'
      const fullSchool = isSuper || req.schoolId ? await resolveSchool(rawSlug) : null
      // Full internal metadata only for super_admin or the school's own members.
      if (fullSchool && (isSuper || fullSchool.id === req.schoolId)) {
        const usage = await prisma.mediaObject?.aggregate({
          where: { schoolId: fullSchool.id, deletedAt: null },
          _sum: { sizeBytes: true },
          _count: { id: true },
        }).catch(() => null)
        const schoolWithStorage = {
          ...fullSchool,
          storageBytes: usage?._sum?.sizeBytes || 0,
          mediaCount: usage?._count?.id || 0,
        }
        return res.json(formatSchoolResponse(schoolWithStorage))
      }

      const publicSchool = await resolvePublicSchool(rawSlug)
      if (!publicSchool) {
        return res.status(404).json({ error: 'Institution not found', school: null })
      }
      res.json(formatSchoolResponse(publicSchool))
    } catch (err) {
      console.error('[schools] lookup failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /**
   * Super Admin & School Admin: Update institution subscription / license / branding / metadata.
   */
  router.patch('/:id', requireAuth(prisma, jwtSecret), requireRole('super_admin', 'school_admin'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const requestedId = req.params.id as string

      // Resolve school by ID or domain slug
      const existingSchool = await prisma.school.findFirst({
        where: {
          OR: [{ id: requestedId }, { domain: requestedId }],
        },
        select: {
          id: true,
          name: true,
          domain: true,
          storageMode: true,
          logo: true,
          banner: true,
        },
      })

      if (!existingSchool) {
        return res.status(404).json({ error: 'Institution not found' })
      }

      const id = existingSchool.id

      // Only super_admin or the school's own admin may update
      if (req.userRole !== 'super_admin' && req.schoolId !== id) {
        return res.status(403).json({ error: 'You are not authorized to update this institution' })
      }

      let parsedBody = req.body || {}
      if (typeof parsedBody === 'string') {
        try {
          parsedBody = JSON.parse(parsedBody)
        } catch {
          parsedBody = {}
        }
      }

      const {
        name,
        nameBn,
        brandName,
        brandColor,
        logo,
        banner,
        bannerPosition,
        motto,
        mottoBn,
        eiin,
        website,
        addressBn,
        sessions,
        breaks,
        subjects,
        status,
        plan,
        expiresAt,
        maxStudents,
        maxTeachers,
        paymentStatus,
        billingCycle,
        storageMode,
        serverUrl,
        folderName,
        phone,
        email,
        address,
        startTime,
        endTime,
        classes,
        classesData,
        routines,
        routinesData,
      } = parsedBody

      const dataToUpdate: any = {}
      if (name !== undefined) dataToUpdate.name = String(name)
      if (nameBn !== undefined) dataToUpdate.nameBn = String(nameBn)
      if (brandName !== undefined) dataToUpdate.brandName = String(brandName)
      if (brandColor !== undefined) dataToUpdate.brandColor = String(brandColor)
      if (bannerPosition !== undefined) {
        dataToUpdate.bannerPosition = typeof bannerPosition === 'object' ? JSON.stringify(bannerPosition) : String(bannerPosition)
      }
      if (motto !== undefined) dataToUpdate.motto = String(motto)
      if (mottoBn !== undefined) dataToUpdate.mottoBn = String(mottoBn)
      if (eiin !== undefined) dataToUpdate.eiin = String(eiin)
      if (website !== undefined) dataToUpdate.website = String(website)
      if (addressBn !== undefined) dataToUpdate.addressBn = String(addressBn)
      if (sessions !== undefined) {
        dataToUpdate.sessions = typeof sessions === 'object' ? JSON.stringify(sessions) : String(sessions)
      }
      if (breaks !== undefined) {
        dataToUpdate.breaks = typeof breaks === 'object' ? JSON.stringify(breaks) : String(breaks)
      }
      if (
        storageMode !== undefined &&
        String(storageMode) !== (existingSchool.storageMode || 'cloud') &&
        req.userRole !== 'super_admin' &&
        (String(storageMode) === 'cloud' ||
          String(storageMode) === 'local_computer' ||
          (existingSchool.storageMode || 'cloud') === 'cloud')
      ) {
        return res.status(403).json({
          error: 'Storage mode transitions require Super Admin approval',
          code: 'STORAGE_SWITCH_APPROVAL_REQUIRED',
        })
      }

      if (storageMode !== undefined) dataToUpdate.storageMode = String(storageMode)
      if (serverUrl !== undefined) dataToUpdate.serverUrl = String(serverUrl)
      if (folderName !== undefined) dataToUpdate.folderName = String(folderName)
      if (phone !== undefined) dataToUpdate.phone = String(phone)
      if (email !== undefined) dataToUpdate.email = String(email)
      if (address !== undefined) dataToUpdate.address = String(address)
      if (startTime !== undefined) dataToUpdate.startTime = String(startTime)
      if (endTime !== undefined) dataToUpdate.endTime = String(endTime)
      if (classes !== undefined || classesData !== undefined) {
        const val = classes !== undefined ? classes : classesData
        if (val !== null) {
          dataToUpdate.classesData = typeof val === 'object' ? JSON.stringify(val) : String(val)
        }
      }
      if (routines !== undefined || routinesData !== undefined) {
        const val = routines !== undefined ? routines : routinesData
        if (val !== null) {
          dataToUpdate.routinesData = typeof val === 'object' ? JSON.stringify(val) : String(val)
        }
      }

      // Institution logo and banner remain available on the server for institution identification and branding
      if (logo !== undefined) {
        if (typeof logo === 'string' && logo.startsWith('data:image/')) {
          dataToUpdate.logo = await uploadBase64Media(storage, prisma, id, 'institution_logo', logo)
        } else {
          dataToUpdate.logo = logo ? String(logo) : null
        }
      }
      if (banner !== undefined) {
        if (typeof banner === 'string' && banner.startsWith('data:image/')) {
          dataToUpdate.banner = await uploadBase64Media(storage, prisma, id, 'institution_banner', banner)
        } else {
          dataToUpdate.banner = banner ? String(banner) : null
        }
      }

      // Privileged license/subscription fields: super_admin only
      if (req.userRole === 'super_admin') {
        const domainLower = (existingSchool.domain || '').toLowerCase().trim()
        const isSystemAccount =
          domainLower === 'edutech' ||
          domainLower === 'main' ||
          existingSchool.name.toLowerCase().includes('edutech platform')
        if (isSystemAccount && status && status !== 'active') {
          return res.status(403).json({
            error: 'Super Admin platform account must remain active and cannot be suspended',
            code: 'SYSTEM_ACCOUNT_PROTECTED',
          })
        }
        if (status !== undefined) dataToUpdate.status = String(status)
        if (plan !== undefined) dataToUpdate.plan = String(plan)
        if (expiresAt !== undefined) {
          dataToUpdate.expiresAt = expiresAt ? new Date(expiresAt) : null
        }
        if (maxStudents !== undefined) dataToUpdate.maxStudents = Number(maxStudents)
        if (maxTeachers !== undefined) dataToUpdate.maxTeachers = Number(maxTeachers)
        if (paymentStatus !== undefined) dataToUpdate.paymentStatus = String(paymentStatus)
        if (billingCycle !== undefined) dataToUpdate.billingCycle = String(billingCycle)
      }

      // Batch-create missing subjects in 2 queries (findMany + createMany) instead of N sequential upserts
      if (Array.isArray(subjects)) {
        const uniqueNames = Array.from(
          new Set(
            subjects
              .map((sub) => (typeof sub === 'string' ? sub.trim() : sub?.name?.trim()))
              .filter((name): name is string => Boolean(name))
          )
        )
        if (uniqueNames.length > 0) {
          const existingSubjects = await prisma.subject
            .findMany({
              where: { schoolId: id, name: { in: uniqueNames } },
              select: { name: true },
            })
            .catch(() => [])
          const existingSet = new Set(existingSubjects.map((s) => s.name))
          const missingNames = uniqueNames.filter((name) => !existingSet.has(name))
          if (missingNames.length > 0) {
            if (typeof prisma.subject.createMany === 'function') {
              await prisma.subject
                .createMany({
                  data: missingNames.map((name) => ({ name, schoolId: id })),
                  skipDuplicates: true,
                })
                .catch(() => {})
            } else {
              await Promise.all(
                missingNames.map((name) =>
                  prisma.subject
                    .upsert({
                      where: { name_schoolId: { name, schoolId: id } },
                      create: { name, schoolId: id },
                      update: {},
                    })
                    .catch(() => {})
                )
              )
            }
          }
        }
      }

      const updated = await prisma.school.update({
        where: { id },
        data: dataToUpdate,
        include: {
          subjects: {
            select: { id: true, name: true, nameBn: true },
          },
        },
      })

      // If user changed or removed their logo, delete previous image from R2 storage and database
      if (logo !== undefined && existingSchool.logo && existingSchool.logo !== updated.logo) {
        await deletePreviousMedia(storage, prisma, id, existingSchool.logo)
      }

      // If user changed or removed their banner, delete previous image from R2 storage and database
      if (banner !== undefined && existingSchool.banner && existingSchool.banner !== updated.banner) {
        await deletePreviousMedia(storage, prisma, id, existingSchool.banner)
      }

      await syncSchoolToNeonAuth(updated)
      if (dataToUpdate.status === 'suspended' || dataToUpdate.status === 'inactive') {
        await prisma.session
          .updateMany({
            where: { user: { schoolId: id, role: { not: 'super_admin' } }, revokedAt: null },
            data: { revokedAt: new Date() },
          })
          .catch(() => {})
        await authPool
          .query(
            `DELETE FROM neon_auth.session s
             USING neon_auth.user u
             WHERE s."userId" = u.id AND u.role <> 'super_admin'
               AND u.id IN (SELECT "userId" FROM neon_auth.member WHERE "organizationId" = $1::uuid)`,
            [id]
          )
          .catch(() => {})
      }

      res.json({ success: true, school: updated })
    } catch (err) {
      if (err instanceof MediaUploadError) {
        return res.status(err.status).json({ error: err.message })
      }
      console.error('[schools] patch failed:', err instanceof Error ? err.stack || err.message : err)
      res.status(500).json({ error: 'Failed to update institution' })
    }
  })

  /**
   * Super Admin only: Delete any school.
   * Unlinks any super_admin users linked to this school so platform super admins
   * are preserved and never locked out. Permanently deletes school records,
   * associated non-super_admin accounts, sessions, and storage objects.
   */
  router.delete('/:id', requireAuth(prisma, jwtSecret), requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawTarget = req.params.id as string
      if (!rawTarget) {
        return res.status(400).json({ error: 'School ID or domain is required' })
      }
      const target = rawTarget.trim()

      const school = await prisma.school.findFirst({
        where: {
          OR: [{ id: target }, { domain: target.toLowerCase() }],
        },
        select: { id: true, name: true, domain: true },
      })

      if (!school) {
        return res.status(404).json({ error: 'Institution not found' })
      }
      const schoolId = school.id

      // Super Admin platform account cannot be deleted
      const domainLower = (school.domain || '').toLowerCase().trim()
      const isSystemAccount =
        domainLower === 'edutech' ||
        domainLower === 'main' ||
        school.name.toLowerCase().includes('edutech platform')
      if (isSystemAccount) {
        return res.status(403).json({
          error: 'Super Admin platform account is permanently protected and cannot be deleted',
          code: 'SYSTEM_ACCOUNT_PROTECTED',
        })
      }

      // Delete all stored media objects for this school in storage (R2/S3/local)
      const mediaList = await prisma.mediaObject.findMany({
        where: { schoolId },
      }).catch(() => [])

      if (storage && mediaList.length > 0) {
        for (let i = 0; i < mediaList.length; i += 10) {
          const chunk = mediaList.slice(i, i + 10)
          await Promise.all(chunk.map((m) => storage.delete(m.objectKey).catch(() => {})))
        }
      }

      // Collect non-super_admin users to clean up from neon_auth if present
      const nonSuperAdminUsers = await prisma.user.findMany({
        where: { schoolId, role: { not: 'super_admin' } },
        select: { id: true, email: true },
      }).catch(() => [])

      await prisma.$transaction(async (tx) => {
        // 1. Unlink any super_admin users from this school so platform super admins
        //    are preserved and never lose access or get deleted
        await tx.user.updateMany({
          where: { schoolId, role: 'super_admin' },
          data: { schoolId: null },
        })

        // 2. Cascade delete school records
        await tx.mediaObject.deleteMany({
          where: { schoolId },
        })
        await tx.notice.deleteMany({
          where: { schoolId },
        })
        await tx.noticeCategory.deleteMany({
          where: { schoolId },
        })
        await tx.student.deleteMany({
          where: { schoolId },
        })
        await tx.teacher.deleteMany({
          where: { schoolId },
        })
        await tx.subject.deleteMany({
          where: { schoolId },
        })
        await tx.department.deleteMany({
          where: { schoolId },
        })
        await tx.designation.deleteMany({
          where: { schoolId },
        })

        // 3. Delete sessions and accounts of non-super_admin users belonging to this school
        await tx.session.deleteMany({
          where: { user: { schoolId, role: { not: 'super_admin' } } },
        })
        await tx.user.deleteMany({
          where: { schoolId, role: { not: 'super_admin' } },
        })

        // 4. Finally delete the school itself
        await tx.school.delete({
          where: { id: schoolId },
        })
      })

      // Clean up neon_auth users if neon_auth exists
      if (nonSuperAdminUsers.length > 0) {
        const userIds = nonSuperAdminUsers.map((u) => u.id)
        const userEmails = nonSuperAdminUsers.map((u) => u.email)
        try {
          await authPool.query(
            `DELETE FROM neon_auth.user WHERE id = ANY($1::uuid[]) OR email = ANY($2::text[])`,
            [userIds, userEmails]
          )
        } catch {
          // neon_auth schema may not exist in test/local environments
        }
      }

      // Audit the deletion
      audit({
        action: 'school.delete',
        actorId: req.userId,
        actorRole: req.userRole,
        schoolId,
        resourceId: schoolId,
        outcome: 'success',
        detail: { schoolName: school.name, domain: school.domain || null },
      })

      res.json({ success: true, id: schoolId, name: school.name })
    } catch (err) {
      console.error('[schools] delete failed:', err instanceof Error ? err.stack || err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  return router
}
