import crypto from 'node:crypto'
import { Router, AppResponse as Response } from "../webRouter"
import { z } from 'zod'
import type { PrismaClient } from '@prisma/client'
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth'
import { requireRole } from '../middleware/rbac'
import { resolveTargetSchool } from '../lib/resolveSchool'
import {
  dbRowToFeePayment,
  lockSchoolRowForUpdate,
  mergeFeePaymentLists,
  parseJsonSafe,
  reserveNextFeeReceiptNo,
  resolveMutableTargetSchool,
  upsertFeePaymentsBatch,
  type FeePaymentPayload,
} from '../lib/examFeeRecords'

const feePaymentItemSchema = z.object({
  id: z.string().max(120).optional(),
  studentId: z.string().min(1).max(120),
  feeStructureId: z.string().max(120).default(''),
  amount: z.number().finite().min(0),
  discount: z.number().finite().min(0).default(0),
  paidAt: z.string().min(1).max(64),
  method: z.string().max(32).default('cash'),
  reference: z.string().max(200).default(''),
  note: z.string().max(1000).default(''),
  collectedBy: z.string().max(120).default(''),
  createdAt: z.string().max(64).optional(),
  batchId: z.string().max(120).optional(),
  forMonth: z.string().max(32).optional(),
  receiptNo: z.string().max(64).optional(),
})

const feePaymentsBatchSchema = z.object({
  schoolId: z.string().max(120).optional(),
  preserveReceiptNo: z.boolean().optional().default(false),
  payments: z.array(feePaymentItemSchema).min(1).max(500),
})

const deletePaymentsBatchSchema = z.object({
  schoolId: z.string().max(120).optional(),
  ids: z.array(z.string().min(1).max(120)).min(1).max(500),
})

export function feesRouter(prisma: PrismaClient, jwtSecret: string) {
  const router = Router()

  /**
   * GET /api/fees
   * Fetch fee structures, payments, categories, waivers, and online payment requests.
   * Merges legacy `School.feesData.payments` with normalized `fee_payments` rows.
   */
  router.get('/', requireAuth(prisma, jwtSecret), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const school = await resolveTargetSchool(prisma, req, jwtSecret, {
        id: true,
        storageMode: true,
        feesData: true,
      })
      if (!school) {
        return res.status(404).json({ error: 'Institution not found' })
      }

      if (req.userRole !== 'super_admin' && req.schoolId !== school.id) {
        return res.status(403).json({ error: 'Forbidden: cross-tenant access denied' })
      }

      if (school.storageMode === 'local_computer') {
        return res.json({
          storageMode: 'local_computer',
          structures: [],
          payments: [],
          feeCategories: [],
          waiverCategories: [],
          waiverEntries: [],
          studentWaivers: [],
          onlinePaymentRequests: [],
        })
      }

      const parsedFees = parseJsonSafe<Record<string, any>>((school as any).feesData, {})

      const feePayDel = (prisma as unknown as { feePaymentRecord?: PrismaClient['feePaymentRecord'] }).feePaymentRecord
      const dbPaymentRows = feePayDel?.findMany
        ? await feePayDel
            .findMany({
              where: { schoolId: school.id },
              orderBy: { serverCreatedAt: 'asc' },
            })
            .catch(() => [])
        : []

      const legacyPayments: FeePaymentPayload[] = Array.isArray(parsedFees?.payments) ? parsedFees.payments : []
      const payments = mergeFeePaymentLists(legacyPayments, dbPaymentRows.map(dbRowToFeePayment))

      const structures = Array.isArray(parsedFees?.structures) ? parsedFees.structures : []
      const feeCategories = Array.isArray(parsedFees?.feeCategories) ? parsedFees.feeCategories : []
      const waiverCategories = Array.isArray(parsedFees?.waiverCategories) ? parsedFees.waiverCategories : []
      const waiverEntries = Array.isArray(parsedFees?.waiverEntries) ? parsedFees.waiverEntries : []
      const studentWaivers = Array.isArray(parsedFees?.studentWaivers) ? parsedFees.studentWaivers : []
      const onlinePaymentRequests = Array.isArray(parsedFees?.onlinePaymentRequests) ? parsedFees.onlinePaymentRequests : []

      res.json({
        structures,
        payments,
        feeCategories,
        waiverCategories,
        waiverEntries,
        studentWaivers,
        onlinePaymentRequests,
      })
    } catch (err) {
      console.error('[fees] GET failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /**
   * PUT /api/fees
   * Save fees structures, categories, waivers, and optional legacy payments using a row-locked transaction.
   */
  router.put('/', requireAuth(prisma, jwtSecret), requireRole('school_admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const resolved = await resolveMutableTargetSchool(prisma, req, {
        id: true,
        storageMode: true,
      })
      if (resolved.errorStatus) {
        return res.status(resolved.errorStatus).json({ error: resolved.errorMessage })
      }
      const school = resolved.school!

      if (school.storageMode === 'local_computer') {
        return res.json({
          success: true,
          message: 'Local computer storage: fees stored locally on PC.',
          structures: [],
          payments: [],
          feeCategories: [],
          waiverCategories: [],
          waiverEntries: [],
          studentWaivers: [],
          onlinePaymentRequests: [],
        })
      }

      if (Array.isArray(req.body.payments) && req.body.payments.length > 50000) {
        return res.status(400).json({ error: 'Payments limit exceeded (max 50,000)' })
      }
      if (Array.isArray(req.body.structures) && req.body.structures.length > 5000) {
        return res.status(400).json({ error: 'Structures limit exceeded (max 5,000)' })
      }

      const feePayDel = (prisma as unknown as { feePaymentRecord?: PrismaClient['feePaymentRecord'] }).feePaymentRecord
      const hasNormalizedPaymentsTable = Boolean(feePayDel?.findMany)

      const updatedFees = await prisma.$transaction(async (tx) => {
        await lockSchoolRowForUpdate(tx, school.id)
        const fresh = await tx.school.findUnique({
          where: { id: school.id },
          select: { feesData: true },
        })
        const existingFees = parseJsonSafe<Record<string, any>>(fresh?.feesData, {})

        let nextPaymentsForJson: any[] = existingFees.payments || []
        if (Array.isArray(req.body.payments)) {
          if (hasNormalizedPaymentsTable) {
            await upsertFeePaymentsBatch(tx, school.id, req.body.payments)
            // Keep `School.feesData` compact when normalized `fee_payments` table is active
            nextPaymentsForJson = []
          } else {
            nextPaymentsForJson = req.body.payments
          }
        }

        const nextFeesData = {
          structures: req.body.structures !== undefined ? req.body.structures : (existingFees.structures || []),
          payments: nextPaymentsForJson,
          feeCategories: req.body.feeCategories !== undefined ? req.body.feeCategories : (existingFees.feeCategories || []),
          waiverCategories: req.body.waiverCategories !== undefined ? req.body.waiverCategories : (existingFees.waiverCategories || []),
          waiverEntries: req.body.waiverEntries !== undefined ? req.body.waiverEntries : (existingFees.waiverEntries || []),
          studentWaivers: req.body.studentWaivers !== undefined ? req.body.studentWaivers : (existingFees.studentWaivers || []),
          onlinePaymentRequests:
            req.body.onlinePaymentRequests !== undefined
              ? req.body.onlinePaymentRequests
              : (existingFees.onlinePaymentRequests || []),
        }

        await tx.school.update({
          where: { id: school.id },
          data: {
            feesData: JSON.stringify(nextFeesData),
          } as any,
        })

        return {
          ...nextFeesData,
          payments: Array.isArray(req.body.payments) ? req.body.payments : nextPaymentsForJson,
        }
      })

      res.json({
        success: true,
        ...updatedFees,
      })
    } catch (err) {
      console.error('[fees] PUT failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /**
   * POST /api/fees/payments/batch
   * Atomic multi-item receipt collection endpoint for high-concurrency counters.
   * Reserves a strictly unique sequential receiptNo via `school_counters` and inserts rows into `fee_payments`
   * without locking the `schools` row or rewriting historical payments.
   */
  router.post(
    '/payments/batch',
    requireAuth(prisma, jwtSecret),
    requireRole('school_admin', 'super_admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = feePaymentsBatchSchema.safeParse(req.body)
        if (!parsed.success) {
          return res.status(400).json({ error: 'Validation failed', details: parsed.error.issues })
        }

        const resolved = await resolveMutableTargetSchool(prisma, req, {
          id: true,
          storageMode: true,
          feesData: true,
        })
        if (resolved.errorStatus) {
          return res.status(resolved.errorStatus).json({ error: resolved.errorMessage })
        }
        const school = resolved.school!

        if (school.storageMode === 'local_computer') {
          return res.json({
            success: true,
            message: 'Local computer storage: payments stored locally on PC.',
            payments: [],
          })
        }

        const existingFees = parseJsonSafe<Record<string, any>>((school as any).feesData, {})
        const legacyPayments: FeePaymentPayload[] = Array.isArray(existingFees.payments) ? existingFees.payments : []
        const nowIso = new Date().toISOString()

        const { receiptNo, insertedPayments } = await prisma.$transaction(async (tx) => {
          const explicitReceipt =
            parsed.data.preserveReceiptNo && parsed.data.payments[0]?.receiptNo
              ? parsed.data.payments[0].receiptNo
              : null

          const assignedReceiptNo =
            explicitReceipt || (await reserveNextFeeReceiptNo(tx, school.id, legacyPayments))

          const prepared: FeePaymentPayload[] = parsed.data.payments.map((p) => ({
            id: p.id || `pay-${crypto.randomUUID()}`,
            studentId: p.studentId,
            feeStructureId: p.feeStructureId || '',
            amount: Number(p.amount) || 0,
            discount: Number(p.discount) || 0,
            paidAt: p.paidAt,
            method: p.method || 'cash',
            reference: p.reference || '',
            note: p.note || '',
            collectedBy: p.collectedBy || '',
            createdAt: p.createdAt || nowIso,
            ...(p.batchId ? { batchId: p.batchId } : {}),
            ...(p.forMonth ? { forMonth: p.forMonth } : {}),
            receiptNo: p.receiptNo && parsed.data.preserveReceiptNo ? p.receiptNo : assignedReceiptNo,
          }))

          const saved = await upsertFeePaymentsBatch(tx, school.id, prepared)
          return { receiptNo: assignedReceiptNo, insertedPayments: saved }
        })

        res.status(201).json({
          success: true,
          receiptNo,
          payments: insertedPayments,
        })
      } catch (err) {
        console.error('[fees/payments/batch] POST failed:', err instanceof Error ? err.message : err)
        res.status(500).json({ error: 'Internal server error' })
      }
    }
  )

  /**
   * POST /api/fees/payments
   * Atomic single payment creation endpoint.
   */
  router.post('/payments', requireAuth(prisma, jwtSecret), requireRole('school_admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const resolved = await resolveMutableTargetSchool(prisma, req, {
        id: true,
        storageMode: true,
        feesData: true,
      })
      if (resolved.errorStatus) {
        return res.status(resolved.errorStatus).json({ error: resolved.errorMessage })
      }
      const school = resolved.school!

      if (school.storageMode === 'local_computer') {
        return res.json({ success: true, message: 'Local computer storage: payment stored locally on PC.' })
      }

      const existingFees = parseJsonSafe<Record<string, any>>((school as any).feesData, {})
      const legacyPayments: FeePaymentPayload[] = Array.isArray(existingFees.payments) ? existingFees.payments : []
      const nowIso = new Date().toISOString()

      const savedPayment = await prisma.$transaction(async (tx) => {
        const receiptNo =
          typeof req.body?.receiptNo === 'string' && req.body.receiptNo.trim()
            ? req.body.receiptNo.trim()
            : await reserveNextFeeReceiptNo(tx, school.id, legacyPayments)

        const payload: FeePaymentPayload = {
          id: typeof req.body?.id === 'string' && req.body.id ? req.body.id : `pay-${crypto.randomUUID()}`,
          studentId: String(req.body?.studentId || ''),
          feeStructureId: String(req.body?.feeStructureId || ''),
          amount: Number(req.body?.amount) || 0,
          discount: Number(req.body?.discount) || 0,
          paidAt: String(req.body?.paidAt || nowIso.split('T')[0]),
          method: String(req.body?.method || 'cash'),
          reference: String(req.body?.reference || ''),
          note: String(req.body?.note || ''),
          collectedBy: String(req.body?.collectedBy || ''),
          createdAt: String(req.body?.createdAt || nowIso),
          ...(req.body?.batchId ? { batchId: String(req.body.batchId) } : {}),
          ...(req.body?.forMonth ? { forMonth: String(req.body.forMonth) } : {}),
          receiptNo,
        }

        const feePayDel = (tx as unknown as { feePaymentRecord?: PrismaClient['feePaymentRecord'] }).feePaymentRecord
        if (feePayDel?.upsert || typeof (tx as { $executeRawUnsafe?: unknown }).$executeRawUnsafe === 'function') {
          await upsertFeePaymentsBatch(tx, school.id, [payload])
        } else {
          await lockSchoolRowForUpdate(tx, school.id)
          legacyPayments.unshift(payload)
          existingFees.payments = legacyPayments
          await tx.school.update({
            where: { id: school.id },
            data: { feesData: JSON.stringify(existingFees) } as any,
          })
        }

        return payload
      })

      res.status(201).json({ success: true, payment: savedPayment })
    } catch (err) {
      console.error('[fees] POST payment failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /**
   * POST /api/fees/payments/delete-batch
   * Atomically deletes payment IDs from normalized `fee_payments` and legacy JSON fallback if present.
   */
  router.post(
    '/payments/delete-batch',
    requireAuth(prisma, jwtSecret),
    requireRole('school_admin', 'super_admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = deletePaymentsBatchSchema.safeParse(req.body)
        if (!parsed.success) {
          return res.status(400).json({ error: 'Validation failed', details: parsed.error.issues })
        }

        const resolved = await resolveMutableTargetSchool(prisma, req, {
          id: true,
          storageMode: true,
          feesData: true,
        })
        if (resolved.errorStatus) {
          return res.status(resolved.errorStatus).json({ error: resolved.errorMessage })
        }
        const school = resolved.school!

        if (school.storageMode === 'local_computer') {
          return res.json({ success: true, deleted: 0 })
        }

        const idsSet = new Set(parsed.data.ids)

        await prisma.$transaction(async (tx) => {
          const feePayDel = (tx as unknown as { feePaymentRecord?: PrismaClient['feePaymentRecord'] }).feePaymentRecord
          if (feePayDel?.deleteMany) {
            await feePayDel.deleteMany({
              where: { schoolId: school.id, id: { in: parsed.data.ids } },
            })
          }

          const existingFees = parseJsonSafe<Record<string, any>>((school as any).feesData, {})
          if (Array.isArray(existingFees.payments) && existingFees.payments.some((p: any) => p && idsSet.has(p.id))) {
            await lockSchoolRowForUpdate(tx, school.id)
            const fresh = await tx.school.findUnique({ where: { id: school.id }, select: { feesData: true } })
            const freshFees = parseJsonSafe<Record<string, any>>(fresh?.feesData, {})
            if (Array.isArray(freshFees.payments)) {
              freshFees.payments = freshFees.payments.filter((p: any) => !p || !idsSet.has(p.id))
              await tx.school.update({
                where: { id: school.id },
                data: { feesData: JSON.stringify(freshFees) } as any,
              })
            }
          }
        })

        res.json({ success: true, deleted: parsed.data.ids.length })
      } catch (err) {
        console.error('[fees/payments/delete-batch] POST failed:', err instanceof Error ? err.message : err)
        res.status(500).json({ error: 'Internal server error' })
      }
    }
  )

  return router
}
