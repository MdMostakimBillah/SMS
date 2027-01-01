import { Router, type AppRequest as Request, type AppResponse as Response } from '../webRouter'
import type { PrismaClient } from '@prisma/client'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth'
import { requireRole, requireSchool } from '../middleware/rbac'
import { audit } from '../audit'
import type { MediaStorage } from '../storage'

export const RETENTION_YEARS = 3

export const UPLOAD_POLICY = {
  student_photo: { maxBytes: 200 * 1024, mimes: ['image/jpeg', 'image/png', 'image/webp'] },
  institution_logo: { maxBytes: 5 * 1024 * 1024, mimes: ['image/jpeg', 'image/png', 'image/webp'] },
  institution_banner: { maxBytes: 5 * 1024 * 1024, mimes: ['image/jpeg', 'image/png', 'image/webp'] },
} as const

export type UploadCategory = keyof typeof UPLOAD_POLICY

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024
const PRESIGN_MAX_TTL_SECONDS = 300

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
}

export function matchesSignature(buf: Buffer | Uint8Array, mime: string): boolean {
  const bytes = Buffer.isBuffer(buf) ? buf : Buffer.from(buf)
  if (mime === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  }
  if (mime === 'image/png') {
    return (
      bytes.length >= 8 &&
      bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    )
  }
  if (mime === 'image/webp') {
    return (
      bytes.length >= 12 &&
      bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
      bytes.subarray(8, 12).toString('ascii') === 'WEBP'
    )
  }
  return false
}

function isUploadCategory(value: string): value is UploadCategory {
  return Object.prototype.hasOwnProperty.call(UPLOAD_POLICY, value)
}

const presignQuerySchema = z.object({
  ttl: z.coerce.number().int().min(1).max(PRESIGN_MAX_TTL_SECONDS).default(PRESIGN_MAX_TTL_SECONDS),
})

async function findAuthorizedRow(prisma: PrismaClient, req: AuthenticatedRequest, id: string) {
  const row = await prisma.mediaObject.findFirst({ where: { id, deletedAt: null } })
  if (!row) return null
  if (req.userRole === 'super_admin') return row
  if (!req.schoolId || row.schoolId !== req.schoolId) return null
  return row
}

export function mediaRouter(prisma: PrismaClient, jwtSecret: string, storage: MediaStorage | null) {
  const router = Router()
  const auth = requireAuth(prisma, jwtSecret)

  const requireStorage = (_req: AuthenticatedRequest, res: Response, next: () => void) => {
    if (!storage) return res.status(503).json({ error: 'Media storage not configured' })
    next()
  }

  router.post(
    '/upload',
    auth,
    requireRole('school_admin', 'hr_admin', 'super_admin'),
    requireSchool,
    requireStorage,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        let form: FormData
        try {
          form = await req.formData()
        } catch {
          return res.status(400).json({ error: 'Invalid multipart form data' })
        }

        const rawSchoolId = form.get('schoolId')
        const schoolId =
          req.userRole === 'super_admin'
            ? (typeof rawSchoolId === 'string' && rawSchoolId.trim()) ||
              (typeof req.query?.schoolId === 'string' && req.query.schoolId.trim()) ||
              (typeof req.headers['x-school-id'] === 'string' && req.headers['x-school-id'].trim()) ||
              req.schoolId ||
              null
            : req.schoolId || null
        if (!schoolId) {
          return res.status(400).json({ error: 'School ID required' })
        }

        const rawCategory = form.get('category')
        const category = typeof rawCategory === 'string' ? rawCategory : ''
        if (!isUploadCategory(category)) {
          return res.status(400).json({ error: 'Invalid upload category' })
        }
        const policy = UPLOAD_POLICY[category]

        const fileEntry = form.get('file')
        if (!fileEntry || typeof fileEntry === 'string') {
          return res.status(400).json({ error: 'File is required' })
        }

        if (fileEntry.size > MAX_UPLOAD_BYTES) {
          return res.status(413).json({ error: 'File exceeds the maximum allowed size' })
        }
        if (fileEntry.size > policy.maxBytes) {
          return res.status(413).json({ error: `File exceeds the ${Math.floor(policy.maxBytes / 1024)} KB limit for ${category}` })
        }
        if (fileEntry.size === 0) {
          return res.status(400).json({ error: 'Empty file' })
        }

        const mime = fileEntry.type
        if (!(policy.mimes as readonly string[]).includes(mime)) {
          return res.status(400).json({ error: `MIME type ${mime} is not allowed for ${category}` })
        }

        const fileBuffer = Buffer.from(await fileEntry.arrayBuffer())
        if (!matchesSignature(fileBuffer, mime)) {
          return res.status(400).json({ error: 'File signature does not match the declared type' })
        }

        const mediaId = randomUUID()
        const fileName = (fileEntry as File).name || 'file'
        const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80) || 'file'
        const objectKey = `schools/${schoolId}/${category}/${mediaId}${EXT_BY_MIME[mime]}`

        await storage!.put(objectKey, fileBuffer, mime)
        try {
          const row = await prisma.mediaObject.create({
            data: {
              id: mediaId,
              schoolId,
              category,
              objectKey,
              fileName: safeName,
              mimeType: mime,
              sizeBytes: fileBuffer.length,
              uploadedById: req.userId ?? null,
            },
          })
          audit({
            action: 'media.upload',
            actorId: req.userId,
            actorRole: req.userRole,
            schoolId,
            resourceId: row.id,
            outcome: 'success',
            detail: { category, sizeBytes: fileBuffer.length, mimeType: mime },
          })
          res.status(201).json(row)
        } catch (err) {
          await storage!.delete(objectKey).catch(() => undefined)
          throw err
        }
      } catch {
        res.status(500).json({ error: 'Internal server error' })
      }
    }
  )

  router.get('/', auth, requireRole('school_admin', 'hr_admin', 'super_admin'), requireStorage, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const requested = typeof req.query.schoolId === 'string' && req.query.schoolId ? req.query.schoolId : undefined
      let where: { schoolId?: string } = {}
      if (req.userRole === 'super_admin') {
        if (requested) where = { schoolId: requested }
      } else {
        if (!req.schoolId) return res.status(403).json({ error: 'No tenant context' })
        where = { schoolId: req.schoolId }
      }

      const media = await prisma.mediaObject.findMany({
        where: { ...where, deletedAt: null },
        orderBy: { createdAt: 'desc' },
      })
      res.json({ data: media, total: media.length })
      if (req.userRole === 'super_admin' && requested) {
        audit({
          action: 'media.list.cross_tenant',
          actorId: req.userId,
          actorRole: req.userRole,
          schoolId: requested,
          outcome: 'success',
          detail: { total: media.length },
        })
      }
    } catch {
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  router.get('/:id/url', auth, requireRole('school_admin', 'hr_admin', 'teacher', 'super_admin'), requireStorage, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const query = presignQuerySchema.parse(req.query)
      const row = await findAuthorizedRow(prisma, req, req.params.id as string)
      if (!row) {
        return res.status(404).json({ error: 'Media not found' })
      }
      const url = await storage!.presignGet(row.objectKey, query.ttl)
      audit({
        action: 'media.download.url',
        actorId: req.userId,
        actorRole: req.userRole,
        schoolId: row.schoolId,
        resourceId: row.id,
        outcome: 'success',
        detail: { crossTenant: req.userRole === 'super_admin' && row.schoolId !== req.schoolId, ttlSeconds: query.ttl },
      })
      res.json({ url, expiresInSeconds: query.ttl, mimeType: row.mimeType })
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ error: 'Validation failed', details: err.issues })
      }
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  router.get('/public/:id', async (req: Request, res: Response) => {
    try {
      if (!storage) {
        res.setHeader('Location', '/favicon.svg')
        res.setHeader('Cache-Control', 'no-store')
        return res.status(302).end()
      }
      const id = req.params.id as string
      if (req.headers['if-none-match'] === `"${id}"`) {
        return res.status(304).end()
      }
      const row = await prisma.mediaObject.findFirst({
        where: {
          id,
          deletedAt: null,
          category: { in: ['institution_logo', 'institution_banner'] },
        },
      })
      if (!row) {
        return res.status(404).json({ error: 'Media not found' })
      }
      const stream = await storage!.getStream(row.objectKey)
      res.setHeader('Content-Type', row.mimeType)
      res.setHeader('Content-Length', String(row.sizeBytes))
      res.setHeader('ETag', `"${row.id}"`)
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Content-Disposition', `inline; filename="${row.fileName.replace(/"/g, '')}"`)
      res.sendStream(stream)
    } catch {
      if (!res.headersSent) res.status(500).json({ error: 'Internal server error' })
    }
  })

  router.get('/:id', auth, requireRole('school_admin', 'hr_admin', 'teacher', 'super_admin'), requireStorage, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const row = await findAuthorizedRow(prisma, req, req.params.id as string)
      if (!row) {
        return res.status(404).json({ error: 'Media not found' })
      }
      const stream = await storage!.getStream(row.objectKey)
      res.setHeader('Content-Type', row.mimeType)
      res.setHeader('Content-Length', String(row.sizeBytes))
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Content-Disposition', `inline; filename="${row.fileName.replace(/"/g, '')}"`)
      audit({
        action: 'media.download.stream',
        actorId: req.userId,
        actorRole: req.userRole,
        schoolId: row.schoolId,
        resourceId: row.id,
        outcome: 'success',
        detail: { crossTenant: req.userRole === 'super_admin' && row.schoolId !== req.schoolId },
      })
      res.sendStream(stream)
    } catch {
      if (!res.headersSent) res.status(500).json({ error: 'Internal server error' })
    }
  })

  router.delete('/:id', auth, requireRole('school_admin', 'hr_admin', 'super_admin'), requireSchool, requireStorage, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const schoolId = req.schoolId as string
      const id = req.params.id as string

      const row = req.userRole === 'super_admin'
        ? await prisma.mediaObject.findFirst({ where: { id, deletedAt: null } })
        : await prisma.mediaObject.findFirst({ where: { id, schoolId, deletedAt: null } })
      if (!row) {
        audit({ action: 'media.delete', actorId: req.userId, actorRole: req.userRole, schoolId: schoolId || 'all', resourceId: id, outcome: 'not_found' })
        return res.status(404).json({ error: 'Media not found' })
      }

      await storage!.delete(row.objectKey)
      const deletedAt = new Date()
      await prisma.mediaObject.updateMany({ where: { id, schoolId: row.schoolId, deletedAt: null }, data: { deletedAt } })
      const retentionUntil = new Date(deletedAt)
      retentionUntil.setFullYear(retentionUntil.getFullYear() + RETENTION_YEARS)

      audit({
        action: 'media.delete',
        actorId: req.userId,
        actorRole: req.userRole,
        schoolId: row.schoolId,
        resourceId: id,
        outcome: 'success',
        detail: { retentionUntil: retentionUntil.toISOString() },
      })
      res.json({ success: true, retentionUntil: retentionUntil.toISOString() })
    } catch {
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  return router
}
