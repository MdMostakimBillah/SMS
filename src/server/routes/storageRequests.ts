import { Router, type AppResponse as Response } from "../webRouter"
import type { PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth'
import { requireRole, requireSchool } from '../middleware/rbac'
import { audit } from '../audit'
import type { MediaStorage } from '../storage'
import {
  collectSchoolCloudSummary,
  exportFullSchoolCloudBundle,
  importSnapshotToCloud,
  purgeSchoolCloudData,
} from '../lib/schoolMigration'

const createRequestSchema = z.object({
  toMode: z.enum(['cloud', 'local_computer']),
  reason: z.string().max(1000).optional(),
  folderName: z.string().max(200).optional(),
  localSummary: z.record(z.string(), z.unknown()).optional(),
  stagedSnapshot: z
    .object({
      metadata: z.record(z.string(), z.unknown()).optional(),
      stores: z.record(z.string(), z.unknown()),
    })
    .optional(),
})

const refreshSnapshotSchema = z.object({
  localSummary: z.record(z.string(), z.unknown()).optional(),
  stagedSnapshot: z.object({
    metadata: z.record(z.string(), z.unknown()).optional(),
    stores: z.record(z.string(), z.unknown()),
  }),
})

const approveSchema = z.object({
  reviewNote: z.string().max(1000).optional(),
  forceImmediatePurge: z.boolean().optional(),
})

const rejectSchema = z.object({
  reviewNote: z.string().max(1000).optional(),
})

const finalizeSchema = z.object({
  folderName: z.string().max(200).optional(),
  verifiedCounts: z.record(z.string(), z.unknown()).optional(),
})

const ACTIVE_STATUSES = ['pending', 'approved_awaiting_local_pull']

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

async function appendSchoolNotification(
  prisma: PrismaClient,
  schoolId: string,
  notification: Record<string, unknown>
): Promise<void> {
  try {
    const row = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, notificationsData: true },
    })
    if (!row) return
    const existing = safeJsonParse<Array<Record<string, unknown>>>(row.notificationsData, [])
    const arr = Array.isArray(existing) ? existing : []
    const merged = [notification, ...arr.filter((n) => n?.id !== notification.id)].slice(0, 200)
    await prisma.school.update({
      where: { id: schoolId },
      data: { notificationsData: JSON.stringify(merged) },
    })
  } catch (err) {
    console.warn('[storageRequests] failed to append notification:', err)
  }
}

async function notifySuperAdmin(
  prisma: PrismaClient,
  notification: Record<string, unknown>
): Promise<void> {
  try {
    const platformSchool = await prisma.school.findFirst({
      where: {
        OR: [{ domain: 'edutech' }, { domain: 'main' }],
      },
      select: { id: true },
    })
    if (platformSchool) {
      await appendSchoolNotification(prisma, platformSchool.id, notification)
    }
  } catch {
    /* ignore */
  }
}

const REQUEST_LIST_SELECT = {
  id: true,
  schoolId: true,
  schoolName: true,
  schoolSlug: true,
  eiin: true,
  fromMode: true,
  toMode: true,
  status: true,
  reason: true,
  requestedById: true,
  requestedByName: true,
  requestedByEmail: true,
  localSummary: true,
  cloudSummary: true,
  cleanupSummary: true,
  reviewedBy: true,
  reviewNote: true,
  reviewedAt: true,
  transferVerifiedAt: true,
  cloudCleanedAt: true,
  createdAt: true,
  updatedAt: true,
} as const

function serializeRequest(
  row: {
    id: string
    schoolId: string
    schoolName: string
    schoolSlug: string
    eiin: string | null
    fromMode: string
    toMode: string
    status: string
    reason: string | null
    requestedById: string | null
    requestedByName: string | null
    requestedByEmail: string | null
    localSummary: string | null
    cloudSummary: string | null
    cleanupSummary: string | null
    reviewedBy: string | null
    reviewNote: string | null
    reviewedAt: Date | null
    transferVerifiedAt: Date | null
    cloudCleanedAt: Date | null
    createdAt: Date
    updatedAt: Date
    stagedSnapshotKey?: string | null
  },
  extra?: { cloudSummaryLive?: unknown }
) {
  return {
    id: row.id,
    schoolId: row.schoolId,
    schoolName: row.schoolName,
    schoolSlug: row.schoolSlug,
    eiin: row.eiin || '',
    fromMode: row.fromMode,
    toMode: row.toMode,
    status: row.status,
    reason: row.reason || '',
    requestedById: row.requestedById,
    requestedByName: row.requestedByName || '',
    requestedByEmail: row.requestedByEmail || '',
    localSummary: safeJsonParse(row.localSummary, null),
    cloudSummary: extra?.cloudSummaryLive ?? safeJsonParse(row.cloudSummary, null),
    cleanupSummary: safeJsonParse(row.cleanupSummary, null),
    hasStagedSnapshot: row.stagedSnapshotKey === 'inline_staged',
    reviewedBy: row.reviewedBy || '',
    reviewNote: row.reviewNote || '',
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    transferVerifiedAt: row.transferVerifiedAt ? row.transferVerifiedAt.toISOString() : null,
    cloudCleanedAt: row.cloudCleanedAt ? row.cloudCleanedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function storageRequestsRouter(
  prisma: PrismaClient,
  jwtSecret: string,
  storage?: MediaStorage | null
) {
  const router = Router()
  const auth = requireAuth(prisma, jwtSecret)

  /**
   * POST /api/storage-requests
   * Institution admin requests switching between Local PC and Provider Cloud.
   */
  router.post(
    '/',
    auth,
    requireRole('school_admin', 'hr_admin'),
    requireSchool,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const schoolId = req.schoolId as string
        const parsed = createRequestSchema.parse(req.body || {})

        const school = await prisma.school.findUnique({
          where: { id: schoolId },
          select: { id: true, name: true, domain: true, eiin: true, storageMode: true },
        })
        if (!school) {
          return res.status(404).json({ error: 'Institution not found' })
        }

        const currentMode = school.storageMode || 'cloud'
        if (currentMode === parsed.toMode) {
          return res.status(400).json({
            error: `Institution is already using ${parsed.toMode} storage`,
          })
        }

        const existingActive = await prisma.storageSwitchRequest.findFirst({
          where: {
            schoolId: school.id,
            status: { in: ACTIVE_STATUSES },
          },
        })
        if (existingActive) {
          return res.status(409).json({
            error: 'An active storage switch request already exists for this institution',
            request: serializeRequest(existingActive),
          })
        }

        const requester = req.userId
          ? await prisma.user.findUnique({
              where: { id: req.userId },
              select: { id: true, name: true, email: true },
            })
          : null

        const cloudSummary = await collectSchoolCloudSummary(prisma, school.id)
        const serializedSnapshot =
          parsed.toMode === 'cloud' && parsed.stagedSnapshot
            ? JSON.stringify(parsed.stagedSnapshot)
            : null

        const created = await prisma.storageSwitchRequest.create({
          data: {
            schoolId: school.id,
            schoolName: school.name,
            schoolSlug: school.domain || school.id,
            eiin: school.eiin || null,
            fromMode: currentMode,
            toMode: parsed.toMode,
            status: 'pending',
            reason: parsed.reason?.trim() || null,
            requestedById: req.userId || null,
            requestedByName: requester?.name || null,
            requestedByEmail: requester?.email || null,
            localSummary: parsed.localSummary ? JSON.stringify(parsed.localSummary) : null,
            cloudSummary: JSON.stringify(cloudSummary),
            stagedSnapshot: serializedSnapshot,
            stagedSnapshotKey: serializedSnapshot ? 'inline_staged' : null,
          },
          select: { ...REQUEST_LIST_SELECT, stagedSnapshotKey: true },
        })

        const directionLabel =
          parsed.toMode === 'cloud'
            ? 'Local PC -> Provider Cloud'
            : 'Provider Cloud -> Local PC'
        const directionLabelBn =
          parsed.toMode === 'cloud'
            ? 'লোকাল পিসি -> প্রোভাইডার ক্লাউড'
            : 'প্রোভাইডার ক্লাউড -> লোকাল পিসি'

        await notifySuperAdmin(prisma, {
          id: `NTF-STR-${created.id}`,
          title: `Storage Switch Request: ${school.name}`,
          titleBn: `স্টোরেজ পরিবর্তনের অনুরোধ: ${school.name}`,
          message: `${school.name} requested to switch storage (${directionLabel}). Open Storage Requests to review and approve.`,
          messageBn: `${school.name} স্টোরেজ মোড (${directionLabelBn}) পরিবর্তনের অনুরোধ পাঠিয়েছে। অনুমোদন বা বাতিল করতে Requests পেজ দেখুন।`,
          type: 'warning',
          category: 'storage_request',
          link: '/super-admin/requests',
          sender: requester?.name || school.name,
          senderRole: 'school_admin',
          read: false,
          createdAt: new Date().toISOString(),
        })

        audit({
          action: 'storage.request_created',
          actorId: req.userId,
          actorRole: req.userRole,
          schoolId: school.id,
          resourceId: created.id,
          outcome: 'success',
          detail: { fromMode: currentMode, toMode: parsed.toMode, staged: Boolean(serializedSnapshot) },
        })

        res.status(201).json({
          success: true,
          request: serializeRequest(created),
        })
      } catch (err) {
        if (err instanceof z.ZodError) {
          return res.status(400).json({ error: 'Invalid request payload', details: err.issues })
        }
        console.error('[storageRequests] POST failed:', err)
        res.status(500).json({ error: 'Failed to submit storage switch request' })
      }
    }
  )

  /**
   * GET /api/storage-requests/mine
   * View active & historical storage switch requests for the authenticated institution.
   */
  router.get(
    '/mine',
    auth,
    requireRole('school_admin', 'hr_admin', 'teacher', 'super_admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const targetSchoolId =
          req.userRole === 'super_admin' && typeof req.query.schoolId === 'string'
            ? req.query.schoolId
            : req.schoolId
        if (!targetSchoolId) {
          return res.json({ requests: [], activeRequest: null })
        }

        const school = await prisma.school.findFirst({
          where: { OR: [{ id: targetSchoolId }, { domain: targetSchoolId }] },
          select: { id: true, storageMode: true },
        })
        if (!school) {
          return res.status(404).json({ error: 'Institution not found' })
        }

        const rows = await prisma.storageSwitchRequest.findMany({
          where: { schoolId: school.id },
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: { ...REQUEST_LIST_SELECT, stagedSnapshotKey: true },
        })

        const serialized = rows.map((r) => serializeRequest(r))
        const activeRequest =
          serialized.find((r) => ACTIVE_STATUSES.includes(r.status)) || null

        res.json({
          storageMode: school.storageMode || 'cloud',
          requests: serialized,
          activeRequest,
        })
      } catch (err) {
        console.error('[storageRequests] GET /mine failed:', err)
        res.status(500).json({ error: 'Failed to load storage requests' })
      }
    }
  )

  /**
   * POST /api/storage-requests/:id/refresh-snapshot
   * Refresh staged Local PC snapshot while request is still pending.
   */
  router.post(
    '/:id/refresh-snapshot',
    auth,
    requireRole('school_admin', 'hr_admin'),
    requireSchool,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const id = req.params.id as string
        const parsed = refreshSnapshotSchema.parse(req.body || {})
        const existing = await prisma.storageSwitchRequest.findUnique({ where: { id } })
        if (!existing || existing.schoolId !== req.schoolId) {
          return res.status(404).json({ error: 'Storage switch request not found' })
        }
        if (existing.status !== 'pending' || existing.toMode !== 'cloud') {
          return res.status(400).json({ error: 'Only pending Local PC -> Cloud requests can update snapshot' })
        }

        const updated = await prisma.storageSwitchRequest.update({
          where: { id },
          data: {
            stagedSnapshot: JSON.stringify(parsed.stagedSnapshot),
            stagedSnapshotKey: 'inline_staged',
            ...(parsed.localSummary ? { localSummary: JSON.stringify(parsed.localSummary) } : {}),
          },
          select: { ...REQUEST_LIST_SELECT, stagedSnapshotKey: true },
        })

        res.json({ success: true, request: serializeRequest(updated) })
      } catch (err) {
        if (err instanceof z.ZodError) {
          return res.status(400).json({ error: 'Invalid snapshot payload', details: err.issues })
        }
        res.status(500).json({ error: 'Failed to refresh staged snapshot' })
      }
    }
  )

  /**
   * DELETE /api/storage-requests/:id
   * School admin cancels their pending storage switch request.
   */
  router.delete(
    '/:id',
    auth,
    requireRole('school_admin', 'hr_admin'),
    requireSchool,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const id = req.params.id as string
        const existing = await prisma.storageSwitchRequest.findUnique({ where: { id } })
        if (!existing || existing.schoolId !== req.schoolId) {
          return res.status(404).json({ error: 'Storage switch request not found' })
        }
        if (existing.status !== 'pending') {
          return res.status(400).json({ error: 'Only pending requests can be cancelled' })
        }

        const updated = await prisma.storageSwitchRequest.update({
          where: { id },
          data: {
            status: 'cancelled',
            stagedSnapshot: null,
            stagedSnapshotKey: null,
          },
          select: { ...REQUEST_LIST_SELECT, stagedSnapshotKey: true },
        })

        res.json({ success: true, request: serializeRequest(updated) })
      } catch {
        res.status(500).json({ error: 'Failed to cancel request' })
      }
    }
  )

  /**
   * GET /api/storage-requests/:id/cloud-export
   * Download complete Provider Cloud bundle (relational + JSON + offline base64 R2 assets).
   */
  router.get(
    '/:id/cloud-export',
    auth,
    requireRole('school_admin', 'hr_admin', 'super_admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const id = req.params.id as string
        const existing = await prisma.storageSwitchRequest.findUnique({ where: { id } })
        if (!existing) {
          return res.status(404).json({ error: 'Storage switch request not found' })
        }

        const isSuper = req.userRole === 'super_admin'
        if (!isSuper && existing.schoolId !== req.schoolId) {
          return res.status(404).json({ error: 'Storage switch request not found' })
        }

        if (!isSuper && existing.status !== 'approved_awaiting_local_pull') {
          return res.status(403).json({
            error: 'Super Admin approval is required before pulling Cloud data for Local PC migration',
          })
        }

        const bundle = await exportFullSchoolCloudBundle(prisma, storage, existing.schoolId)
        res.json(bundle)
      } catch (err) {
        console.error('[storageRequests] cloud-export failed:', err)
        res.status(500).json({ error: 'Failed to export Provider Cloud data' })
      }
    }
  )

  /**
   * POST /api/storage-requests/:id/finalize-local
   * Executed after the institution verifies all Cloud data was saved to Local PC storage.
   * Atomically cleans & frees all Provider Cloud records and R2 files for this institution.
   */
  router.post(
    '/:id/finalize-local',
    auth,
    requireRole('school_admin', 'hr_admin', 'super_admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const id = req.params.id as string
        const parsed = finalizeSchema.parse(req.body || {})
        const existing = await prisma.storageSwitchRequest.findUnique({ where: { id } })
        if (!existing) {
          return res.status(404).json({ error: 'Storage switch request not found' })
        }

        const isSuper = req.userRole === 'super_admin'
        if (!isSuper && existing.schoolId !== req.schoolId) {
          return res.status(404).json({ error: 'Storage switch request not found' })
        }

        if (existing.toMode !== 'local_computer' || existing.status !== 'approved_awaiting_local_pull') {
          return res.status(400).json({
            error: 'Request is not awaiting Local PC transfer verification',
          })
        }

        const now = new Date()
        const completionNotif = {
          id: `NTF-LOCAL-DONE-${existing.id}`,
          title: 'Local PC Migration Completed & Cloud Freed',
          titleBn: 'লোকাল পিসি মাইগ্রেশন সম্পন্ন ও ক্লাউড পরিষ্কার হয়েছে',
          message:
            'All institution data has been transferred to Local PC storage and Provider Cloud data/files for this institution have been cleaned.',
          messageBn:
            'প্রতিষ্ঠানের সকল ডাটা লোকাল পিসি স্টোরেজে স্থানান্তরিত হয়েছে এবং প্রোভাইডার ক্লাউডের সকল ডাটা ও ফাইল সম্পূর্ণ পরিষ্কার করা হয়েছে।',
          type: 'success',
          category: 'storage_request',
          read: false,
          createdAt: now.toISOString(),
        }

        const cleanupSummary = await purgeSchoolCloudData(prisma, storage, existing.schoolId, {
          folderName: parsed.folderName,
          completionNotification: completionNotif,
          actorId: req.userId,
          actorRole: req.userRole,
        })

        const updated = await prisma.storageSwitchRequest.update({
          where: { id: existing.id },
          data: {
            status: 'completed',
            stagedSnapshot: null,
            stagedSnapshotKey: null,
            transferVerifiedAt: now,
            cloudCleanedAt: now,
            cleanupSummary: JSON.stringify({
              ...cleanupSummary,
              verifiedCounts: parsed.verifiedCounts || null,
            }),
          },
          select: { ...REQUEST_LIST_SELECT, stagedSnapshotKey: true },
        })

        await notifySuperAdmin(prisma, {
          id: `NTF-SA-CLEANED-${existing.id}`,
          title: `Cloud Storage Freed: ${existing.schoolName}`,
          titleBn: `ক্লাউড স্টোরেজ পরিষ্কার সম্পন্ন: ${existing.schoolName}`,
          message: `${existing.schoolName} verified Local PC transfer. Provider Cloud cleaned (${cleanupSummary.freedBytes} bytes freed, ${cleanupSummary.deletedMediaCount} files removed).`,
          messageBn: `${existing.schoolName} এর লোকাল পিসি মাইগ্রেশন সম্পন্ন হয়েছে এবং প্রোভাইডার ক্লাউড থেকে সকল ডাটা ও ${cleanupSummary.deletedMediaCount}টি ফাইল মুছে স্টোরেজ ফ্রি করা হয়েছে।`,
          type: 'info',
          category: 'storage_request',
          link: '/super-admin/requests',
          sender: existing.schoolName,
          senderRole: 'system',
          read: false,
          createdAt: now.toISOString(),
        })

        res.json({
          success: true,
          request: serializeRequest(updated),
          cleanupSummary,
        })
      } catch (err) {
        if (err instanceof z.ZodError) {
          return res.status(400).json({ error: 'Invalid verification payload', details: err.issues })
        }
        console.error('[storageRequests] finalize-local failed:', err)
        res.status(500).json({ error: 'Failed to finalize Local PC switch and clean cloud storage' })
      }
    }
  )

  /**
   * GET /api/storage-requests
   * Super Admin list of all storage switch requests with live cloud storage stats.
   */
  router.get(
    '/',
    auth,
    requireRole('super_admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined
        const rows = await prisma.storageSwitchRequest.findMany({
          where: statusFilter && statusFilter !== 'all' ? { status: statusFilter } : undefined,
          orderBy: { createdAt: 'desc' },
          select: { ...REQUEST_LIST_SELECT, stagedSnapshotKey: true },
        })

        const schoolIds = Array.from(new Set(rows.map((r) => r.schoolId)))
        const liveSummaries = new Map<string, Awaited<ReturnType<typeof collectSchoolCloudSummary>>>()
        await Promise.all(
          schoolIds.map(async (sid) => {
            liveSummaries.set(sid, await collectSchoolCloudSummary(prisma, sid))
          })
        )

        const requests = rows.map((r) =>
          serializeRequest(r, { cloudSummaryLive: liveSummaries.get(r.schoolId) })
        )
        const pendingCount = rows.filter((r) => r.status === 'pending').length
        const awaitingTransferCount = rows.filter(
          (r) => r.status === 'approved_awaiting_local_pull'
        ).length

        res.json({
          requests,
          pendingCount,
          awaitingTransferCount,
        })
      } catch (err) {
        console.error('[storageRequests] GET list failed:', err)
        res.status(500).json({ error: 'Failed to load storage requests' })
      }
    }
  )

  /**
   * POST /api/storage-requests/:id/approve
   * Super Admin approves switching between Local PC and Provider Cloud.
   */
  router.post(
    '/:id/approve',
    auth,
    requireRole('super_admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const id = req.params.id as string
        const parsed = approveSchema.parse(req.body || {})
        const existing = await prisma.storageSwitchRequest.findUnique({ where: { id } })
        if (!existing) {
          return res.status(404).json({ error: 'Storage switch request not found' })
        }

        if (!ACTIVE_STATUSES.includes(existing.status)) {
          return res.status(400).json({ error: 'Request has already been resolved' })
        }

        const now = new Date()
        const reviewer = existing.reviewedBy || 'Super Admin'

        // Case 1: Local PC -> Provider Cloud (import staged snapshot immediately into Cloud)
        if (existing.toMode === 'cloud') {
          const snapshotObj = existing.stagedSnapshot
            ? safeJsonParse<{ stores?: Record<string, unknown> }>(existing.stagedSnapshot, {})
            : {}
          const importedSummary = await importSnapshotToCloud(
            prisma,
            storage,
            existing.schoolId,
            snapshotObj
          )

          await appendSchoolNotification(prisma, existing.schoolId, {
            id: `NTF-CLOUD-APPROVED-${existing.id}`,
            title: 'Approved: Switched to Provider Cloud Storage',
            titleBn: 'অনুমোদিত: প্রোভাইডার ক্লাউড স্টোরেজ সক্রিয় হয়েছে',
            message:
              'Super Admin approved your Provider Cloud request and migrated your staged data to the cloud database.',
            messageBn:
              'সুপার অ্যাডমিন আপনার প্রোভাইডার ক্লাউড অনুরোধ অনুমোদন করেছেন এবং আপনার ডাটা ক্লাউড ডেটাবেজে সংরক্ষিত হয়েছে।',
            type: 'success',
            category: 'storage_request',
            read: false,
            createdAt: now.toISOString(),
          })

          const updated = await prisma.storageSwitchRequest.update({
            where: { id },
            data: {
              status: 'completed',
              stagedSnapshot: null,
              stagedSnapshotKey: null,
              cloudSummary: JSON.stringify(importedSummary),
              reviewedBy: reviewer,
              reviewNote: parsed.reviewNote?.trim() || null,
              reviewedAt: now,
              transferVerifiedAt: now,
            },
            select: { ...REQUEST_LIST_SELECT, stagedSnapshotKey: true },
          })

          audit({
            action: 'storage.approved_to_cloud',
            actorId: req.userId,
            actorRole: req.userRole,
            schoolId: existing.schoolId,
            resourceId: existing.id,
            outcome: 'success',
            detail: { ...importedSummary },
          })

          return res.json({
            success: true,
            request: serializeRequest(updated),
            importedSummary,
          })
        }

        // Case 2: Provider Cloud -> Local PC
        if (parsed.forceImmediatePurge) {
          const cleanupSummary = await purgeSchoolCloudData(prisma, storage, existing.schoolId, {
            completionNotification: {
              id: `NTF-LOCAL-PURGED-${existing.id}`,
              title: 'Switched to Local PC & Provider Cloud Cleaned',
              titleBn: 'লোকাল পিসিতে পরিবর্তন ও ক্লাউড স্টোরেজ পরিষ্কার সম্পন্ন',
              message:
                'Super Admin approved Local PC storage and cleaned Provider Cloud data for your institution.',
              messageBn:
                'সুপার অ্যাডমিন লোকাল পিসি স্টোরেজ অনুমোদন করেছেন এবং প্রোভাইডার ক্লাউড স্টোরেজ পরিষ্কার করেছেন।',
              type: 'success',
              category: 'storage_request',
              read: false,
              createdAt: now.toISOString(),
            },
            actorId: req.userId,
            actorRole: req.userRole,
          })

          const updated = await prisma.storageSwitchRequest.update({
            where: { id },
            data: {
              status: 'completed',
              stagedSnapshot: null,
              stagedSnapshotKey: null,
              reviewedBy: reviewer,
              reviewNote: parsed.reviewNote?.trim() || null,
              reviewedAt: now,
              transferVerifiedAt: now,
              cloudCleanedAt: now,
              cleanupSummary: JSON.stringify(cleanupSummary),
            },
            select: { ...REQUEST_LIST_SELECT, stagedSnapshotKey: true },
          })

          return res.json({
            success: true,
            request: serializeRequest(updated),
            cleanupSummary,
          })
        }

        // Safe Two-Phase Default: Authorize institution client to pull full Cloud export -> verify -> purge
        const updated = await prisma.storageSwitchRequest.update({
          where: { id },
          data: {
            status: 'approved_awaiting_local_pull',
            reviewedBy: reviewer,
            reviewNote: parsed.reviewNote?.trim() || null,
            reviewedAt: now,
          },
          select: { ...REQUEST_LIST_SELECT, stagedSnapshotKey: true },
        })

        await appendSchoolNotification(prisma, existing.schoolId, {
          id: `NTF-LOCAL-APPROVED-${existing.id}`,
          title: 'Approved: Download Data & Switch to Local PC',
          titleBn: 'অনুমোদিত: ডাটা লোকাল পিসিতে ডাউনলোড করুন',
          message:
            'Super Admin approved switching to Local PC storage. Open Settings → Storage & deployment to save all cloud records to your PC and free Provider Cloud.',
          messageBn:
            'সুপার অ্যাডমিন লোকাল পিসি স্টোরেজে পরিবর্তনের অনুমোদন দিয়েছেন। Settings → Storage & deployment-এ গিয়ে আপনার সকল ডাটা পিসিতে সেভ করুন এবং ক্লাউড স্টোরেজ ফ্রি করুন।',
          type: 'info',
          category: 'storage_request',
          read: false,
          createdAt: now.toISOString(),
        })

        audit({
          action: 'storage.approved_awaiting_local_pull',
          actorId: req.userId,
          actorRole: req.userRole,
          schoolId: existing.schoolId,
          resourceId: existing.id,
          outcome: 'success',
        })

        res.json({
          success: true,
          request: serializeRequest(updated),
        })
      } catch (err) {
        if (err instanceof z.ZodError) {
          return res.status(400).json({ error: 'Invalid request payload', details: err.issues })
        }
        console.error('[storageRequests] approve failed:', err)
        res.status(500).json({ error: 'Failed to approve storage switch request' })
      }
    }
  )

  /**
   * POST /api/storage-requests/:id/reject
   * Super Admin rejects a pending storage switch request and clears any staged snapshot.
   */
  router.post(
    '/:id/reject',
    auth,
    requireRole('super_admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const id = req.params.id as string
        const parsed = rejectSchema.parse(req.body || {})
        const existing = await prisma.storageSwitchRequest.findUnique({ where: { id } })
        if (!existing) {
          return res.status(404).json({ error: 'Storage switch request not found' })
        }
        if (!ACTIVE_STATUSES.includes(existing.status)) {
          return res.status(400).json({ error: 'Request has already been resolved' })
        }

        const now = new Date()
        const note = parsed.reviewNote?.trim() || 'Declined by Super Admin'

        const updated = await prisma.storageSwitchRequest.update({
          where: { id },
          data: {
            status: 'rejected',
            stagedSnapshot: null,
            stagedSnapshotKey: null,
            reviewedBy: 'Super Admin',
            reviewNote: note,
            reviewedAt: now,
          },
          select: { ...REQUEST_LIST_SELECT, stagedSnapshotKey: true },
        })

        await appendSchoolNotification(prisma, existing.schoolId, {
          id: `NTF-STR-REJECTED-${existing.id}`,
          title: 'Storage Switch Request Declined',
          titleBn: 'স্টোরেজ পরিবর্তনের অনুরোধ বাতিল হয়েছে',
          message: `Super Admin declined your request to switch to ${existing.toMode}: ${note}`,
          messageBn: `সুপার অ্যাডমিন আপনার স্টোরেজ পরিবর্তনের অনুরোধটি বাতিল করেছেন: ${note}`,
          type: 'warning',
          category: 'storage_request',
          read: false,
          createdAt: now.toISOString(),
        })

        audit({
          action: 'storage.request_rejected',
          actorId: req.userId,
          actorRole: req.userRole,
          schoolId: existing.schoolId,
          resourceId: existing.id,
          outcome: 'success',
          detail: { reviewNote: note },
        })

        res.json({
          success: true,
          request: serializeRequest(updated),
        })
      } catch (err) {
        if (err instanceof z.ZodError) {
          return res.status(400).json({ error: 'Invalid rejection payload', details: err.issues })
        }
        res.status(500).json({ error: 'Failed to reject storage switch request' })
      }
    }
  )

  return router
}
