import { Router, AppRequest as Request, AppResponse as Response } from "../webRouter"
import { z } from 'zod'
import type { PrismaClient } from '@prisma/client'
import { requireAuth, optionalAuth, type AuthenticatedRequest } from '../middleware/auth'
import { requireRole } from '../middleware/rbac'
import { resolveTargetSchool } from '../lib/resolveSchool'
import {
  computeGradeFromScore,
  dbRowToExamAttendance,
  dbRowToExamMark,
  lockSchoolRowForUpdate,
  mergeExamAttendanceLists,
  mergeMarkLists,
  parseJsonSafe,
  resolveMutableTargetSchool,
  upsertExamAttendancesBatch,
  upsertExamMarksBatch,
  type ExamAttendancePayload,
  type ExamMarkPayload,
} from '../lib/examFeeRecords'

const markBatchItemSchema = z.object({
  id: z.string().max(120).optional(),
  examId: z.string().min(1).max(120),
  studentId: z.string().min(1).max(120),
  subjectId: z.string().min(1).max(120),
  classId: z.string().max(120).default(''),
  sectionId: z.string().max(120).default(''),
  subExamMarks: z.record(z.string(), z.number().finite()).default({}),
  totalMarks: z.number().finite().optional(),
  grade: z.string().max(16).optional(),
  enteredAt: z.string().max(64).optional(),
  updatedAt: z.string().max(64).optional(),
})

const marksBatchSchema = z.object({
  schoolId: z.string().max(120).optional(),
  marks: z.array(markBatchItemSchema).min(1).max(2000),
  entryStatus: z
    .object({
      examId: z.string().min(1).max(120),
      classId: z.string().min(1).max(120),
      sectionId: z.string().max(120).default(''),
      subjectId: z.string().min(1).max(120),
      teacherId: z.string().max(120).optional().default(''),
      status: z.enum(['pending', 'in-progress', 'completed', 'locked']),
      totalStudents: z.number().int().min(0).default(0),
      enteredCount: z.number().int().min(0).default(0),
      lockedAt: z.string().nullable().optional(),
    })
    .optional(),
})

const attendanceBatchSchema = z.object({
  schoolId: z.string().max(120).optional(),
  attendances: z
    .array(
      z.object({
        id: z.string().max(120).optional(),
        examId: z.string().min(1).max(120),
        studentId: z.string().min(1).max(120),
        classId: z.string().max(120).default(''),
        sectionId: z.string().max(120).default(''),
        date: z.string().min(1).max(40),
        shift: z.string().max(32).default('morning'),
        status: z.enum(['present', 'absent', 'late']).default('present'),
        scannedBy: z.string().max(120).optional().default(''),
        scannedAt: z.string().max(64).optional().default(''),
      })
    )
    .min(1)
    .max(2000),
})

export function examsRouter(prisma: PrismaClient, jwtSecret: string) {
  const router = Router()

  /**
   * GET /api/exams
   * Fetch examination configurations, schedules, marks, and result configs for the institution.
   * Merges legacy `School.examsData` arrays with high-concurrency normalized `exam_marks` and `exam_attendances`.
   */
  router.get('/', optionalAuth(prisma, jwtSecret), async (req: Request, res: Response) => {
    try {
      const school = await resolveTargetSchool(prisma, req, jwtSecret, {
        id: true,
        storageMode: true,
        examsData: true,
      })
      if (!school) {
        return res.status(404).json({ error: 'Institution not found' })
      }

      const authReq = req as AuthenticatedRequest
      if (authReq.userRole && authReq.userRole !== 'super_admin' && authReq.schoolId !== school.id) {
        return res.status(403).json({ error: 'Forbidden: cross-tenant access denied' })
      }

      const examIdFilter = typeof req.query.examId === 'string' && req.query.examId.trim() ? req.query.examId.trim() : undefined
      const metaOnly = req.query.metaOnly === '1' || req.query.metaOnly === 'true'

      const parsedExams = parseJsonSafe<Record<string, any>>((school as any).examsData, {})

      const examMarkDel = (prisma as unknown as { examMark?: PrismaClient['examMark'] }).examMark
      const examAttDel = (prisma as unknown as { examAttendanceRecord?: PrismaClient['examAttendanceRecord'] }).examAttendanceRecord

      const [dbMarkRows, dbAttRows] = metaOnly
        ? [[], []]
        : await Promise.all([
            examMarkDel?.findMany
              ? examMarkDel
                  .findMany({
                    where: { schoolId: school.id, ...(examIdFilter ? { examId: examIdFilter } : {}) },
                  })
                  .catch(() => [])
              : Promise.resolve([]),
            examAttDel?.findMany
              ? examAttDel
                  .findMany({
                    where: { schoolId: school.id, ...(examIdFilter ? { examId: examIdFilter } : {}) },
                  })
                  .catch(() => [])
              : Promise.resolve([]),
          ])

      const legacyMarks: ExamMarkPayload[] = Array.isArray(parsedExams?.studentMarks) ? parsedExams.studentMarks : []
      const legacyAtts: ExamAttendancePayload[] = Array.isArray(parsedExams?.attendances) ? parsedExams.attendances : []

      const mergedMarks = metaOnly
        ? []
        : mergeMarkLists(
            examIdFilter ? legacyMarks.filter((m) => m.examId === examIdFilter) : legacyMarks,
            dbMarkRows.map(dbRowToExamMark)
          )

      const mergedAtts = metaOnly
        ? []
        : mergeExamAttendanceLists(
            examIdFilter ? legacyAtts.filter((a) => a.examId === examIdFilter) : legacyAtts,
            dbAttRows.map(dbRowToExamAttendance)
          )

      res.json({
        storageMode: school.storageMode,
        examConfigs: Array.isArray(parsedExams?.examConfigs) ? parsedExams.examConfigs : [],
        subjectMarkConfigs: Array.isArray(parsedExams?.subjectMarkConfigs) ? parsedExams.subjectMarkConfigs : [],
        studentMarks: mergedMarks,
        routines: Array.isArray(parsedExams?.routines) ? parsedExams.routines : [],
        rooms: Array.isArray(parsedExams?.rooms) ? parsedExams.rooms : [],
        seatPlans: Array.isArray(parsedExams?.seatPlans) ? parsedExams.seatPlans : [],
        invigilators: Array.isArray(parsedExams?.invigilators) ? parsedExams.invigilators : [],
        attendances: mergedAtts,
        omrConfigs: Array.isArray(parsedExams?.omrConfigs) ? parsedExams.omrConfigs : [],
        extraMarks: Array.isArray(parsedExams?.extraMarks) ? parsedExams.extraMarks : [],
        extraMarkTypes: Array.isArray(parsedExams?.extraMarkTypes) ? parsedExams.extraMarkTypes : [],
        marksheetConfigs: Array.isArray(parsedExams?.marksheetConfigs) ? parsedExams.marksheetConfigs : [],
        generalAbilities: Array.isArray(parsedExams?.generalAbilities) ? parsedExams.generalAbilities : [],
        gradeScales: Array.isArray(parsedExams?.gradeScales) ? parsedExams.gradeScales : [],
        workingDays: Array.isArray(parsedExams?.workingDays) ? parsedExams.workingDays : [],
        promotions: Array.isArray(parsedExams?.promotions) ? parsedExams.promotions : [],
        cumulativeSheets: Array.isArray(parsedExams?.cumulativeSheets) ? parsedExams.cumulativeSheets : [],
        marksEntryStatuses: Array.isArray(parsedExams?.marksEntryStatuses) ? parsedExams.marksEntryStatuses : [],
        omrTemplates: Array.isArray(parsedExams?.omrTemplates) ? parsedExams.omrTemplates : [],
        markAdjustments: Array.isArray(parsedExams?.markAdjustments) ? parsedExams.markAdjustments : [],
      })
    } catch (err) {
      console.error('[exams] GET failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  /**
   * POST /api/exams/marks/batch
   * Atomic, zero-lock-contention mark upsert endpoint for concurrent multi-teacher mark entry.
   * Only transmits & updates the changed student marks (~1-5 KB) instead of rewriting all exam JSON blobs.
   */
  router.post(
    '/marks/batch',
    requireAuth(prisma, jwtSecret),
    requireRole('school_admin', 'teacher', 'super_admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = marksBatchSchema.safeParse(req.body)
        if (!parsed.success) {
          return res.status(400).json({ error: 'Validation failed', details: parsed.error.issues })
        }

        const resolved = await resolveMutableTargetSchool(prisma, req, {
          id: true,
          storageMode: true,
          examsData: true,
        })
        if (resolved.errorStatus) {
          return res.status(resolved.errorStatus).json({ error: resolved.errorMessage })
        }
        const school = resolved.school!

        const existingExams = parseJsonSafe<Record<string, any>>((school as any).examsData, {})
        const statuses: any[] = Array.isArray(existingExams.marksEntryStatuses) ? existingExams.marksEntryStatuses : []
        const subjectConfigs: any[] = Array.isArray(existingExams.subjectMarkConfigs) ? existingExams.subjectMarkConfigs : []

        // Enforce lock guard for non-empty locked subjects
        for (const item of parsed.data.marks) {
          const locked = statuses.some(
            (m) =>
              m.examId === item.examId &&
              m.classId === item.classId &&
              (!m.sectionId || m.sectionId === item.sectionId) &&
              m.subjectId === item.subjectId &&
              m.status === 'locked'
          )
          if (locked) {
            return res.status(409).json({
              error: 'Marks for this subject are locked and cannot be edited.',
              code: 'MARKS_LOCKED',
            })
          }
        }

        const configMap = new Map<string, number>()
        for (const sc of subjectConfigs) {
          if (sc?.examId && sc?.subjectId) {
            configMap.set(`${sc.examId}|${sc.classId || ''}|${sc.subjectId}`, Number(sc.fullMarks) || 100)
            configMap.set(`${sc.examId}||${sc.subjectId}`, Number(sc.fullMarks) || 100)
          }
        }

        const nowIso = new Date().toISOString()
        const normalizedMarks: ExamMarkPayload[] = parsed.data.marks.map((m) => {
          const total =
            m.totalMarks !== undefined
              ? m.totalMarks
              : Object.values(m.subExamMarks || {}).reduce((a, b) => a + (Number(b) || 0), 0)
          const fullMarks =
            configMap.get(`${m.examId}|${m.classId}|${m.subjectId}`) ??
            configMap.get(`${m.examId}||${m.subjectId}`) ??
            100
          const grade = m.grade || computeGradeFromScore(total, fullMarks)
          return {
            id: m.id,
            examId: m.examId,
            studentId: m.studentId,
            subjectId: m.subjectId,
            classId: m.classId,
            sectionId: m.sectionId,
            subExamMarks: m.subExamMarks,
            totalMarks: total,
            grade,
            enteredAt: m.enteredAt || nowIso,
            updatedAt: m.updatedAt || nowIso,
          }
        })

        const entryStatus = parsed.data.entryStatus

        const savedMarks = await prisma.$transaction(async (tx) => {
          const upserted = await upsertExamMarksBatch(tx, school.id, normalizedMarks)

          if (entryStatus) {
            await lockSchoolRowForUpdate(tx, school.id)
            const freshSchool = await tx.school.findUnique({
              where: { id: school.id },
              select: { examsData: true },
            })
            const freshExams = parseJsonSafe<Record<string, any>>(freshSchool?.examsData, {})
            const list: any[] = Array.isArray(freshExams.marksEntryStatuses) ? [...freshExams.marksEntryStatuses] : []
            const idx = list.findIndex(
              (s) =>
                s.examId === entryStatus.examId &&
                s.classId === entryStatus.classId &&
                (s.sectionId || '') === (entryStatus.sectionId || '') &&
                s.subjectId === entryStatus.subjectId
            )
            const prev = idx >= 0 ? list[idx] : null
            const changed =
              !prev ||
              prev.status !== entryStatus.status ||
              prev.enteredCount !== entryStatus.enteredCount ||
              prev.totalStudents !== entryStatus.totalStudents
            if (changed) {
              if (idx >= 0) {
                list[idx] = { ...prev, ...entryStatus }
              } else {
                list.push({ id: `MES-${Date.now()}`, ...entryStatus, lockedAt: entryStatus.lockedAt ?? null })
              }
              freshExams.marksEntryStatuses = list
              await tx.school.update({
                where: { id: school.id },
                data: { examsData: JSON.stringify(freshExams) } as any,
              })
            }
          }

          return upserted
        })

        res.json({
          success: true,
          count: savedMarks.length,
          updatedMarks: savedMarks,
          serverTime: nowIso,
        })
      } catch (err) {
        console.error('[exams/marks/batch] POST failed:', err instanceof Error ? err.message : err)
        res.status(500).json({ error: 'Internal server error' })
      }
    }
  )

  /**
   * POST /api/exams/attendance/batch
   * Atomic exam attendance upsert endpoint (no lock on `schools` row).
   */
  router.post(
    '/attendance/batch',
    requireAuth(prisma, jwtSecret),
    requireRole('school_admin', 'teacher', 'super_admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = attendanceBatchSchema.safeParse(req.body)
        if (!parsed.success) {
          return res.status(400).json({ error: 'Validation failed', details: parsed.error.issues })
        }

        const resolved = await resolveMutableTargetSchool(prisma, req, { id: true, storageMode: true })
        if (resolved.errorStatus) {
          return res.status(resolved.errorStatus).json({ error: resolved.errorMessage })
        }
        const school = resolved.school!

        const saved = await prisma.$transaction(async (tx) => {
          return upsertExamAttendancesBatch(tx, school.id, parsed.data.attendances)
        })

        res.json({
          success: true,
          count: saved.length,
          attendances: saved,
        })
      } catch (err) {
        console.error('[exams/attendance/batch] POST failed:', err instanceof Error ? err.message : err)
        res.status(500).json({ error: 'Internal server error' })
      }
    }
  )

  /**
   * PUT /api/exams
   * Save examination configurations, routines, and results for the institution.
   * Uses row-level FOR UPDATE locking inside a transaction and keeps normalized tables synced.
   */
  router.put('/', requireAuth(prisma, jwtSecret), requireRole('school_admin', 'teacher', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const resolved = await resolveMutableTargetSchool(prisma, req, {
        id: true,
        storageMode: true,
      })
      if (resolved.errorStatus) {
        return res.status(resolved.errorStatus).json({ error: resolved.errorMessage })
      }
      const schoolId = resolved.school!.id

      const sanitizeArray = (val: any) => {
        if (!Array.isArray(val)) return undefined
        return val.slice(0, 50000)
      }

      const result = await prisma.$transaction(async (tx) => {
        await lockSchoolRowForUpdate(tx, schoolId)
        const fresh = await tx.school.findUnique({
          where: { id: schoolId },
          select: { examsData: true },
        })
        const existingExams = parseJsonSafe<Record<string, any>>(fresh?.examsData, {})

        const incomingMarks = sanitizeArray(req.body.studentMarks)
        const incomingAttendances = sanitizeArray(req.body.attendances)

        if (incomingMarks && incomingMarks.length > 0) {
          await upsertExamMarksBatch(tx, schoolId, incomingMarks)
        }
        if (incomingAttendances && incomingAttendances.length > 0) {
          await upsertExamAttendancesBatch(tx, schoolId, incomingAttendances)
        }

        const updatedExams = {
          examConfigs: req.body.examConfigs !== undefined ? (sanitizeArray(req.body.examConfigs) ?? existingExams.examConfigs ?? []) : (existingExams.examConfigs || []),
          subjectMarkConfigs: req.body.subjectMarkConfigs !== undefined ? (sanitizeArray(req.body.subjectMarkConfigs) ?? existingExams.subjectMarkConfigs ?? []) : (existingExams.subjectMarkConfigs || []),
          studentMarks: incomingMarks !== undefined ? incomingMarks : (existingExams.studentMarks || []),
          routines: req.body.routines !== undefined ? (sanitizeArray(req.body.routines) ?? existingExams.routines ?? []) : (existingExams.routines || []),
          rooms: req.body.rooms !== undefined ? (sanitizeArray(req.body.rooms) ?? existingExams.rooms ?? []) : (existingExams.rooms || []),
          seatPlans: req.body.seatPlans !== undefined ? (sanitizeArray(req.body.seatPlans) ?? existingExams.seatPlans ?? []) : (existingExams.seatPlans || []),
          invigilators: req.body.invigilators !== undefined ? (sanitizeArray(req.body.invigilators) ?? existingExams.invigilators ?? []) : (existingExams.invigilators || []),
          attendances: incomingAttendances !== undefined ? incomingAttendances : (existingExams.attendances || []),
          omrConfigs: req.body.omrConfigs !== undefined ? (sanitizeArray(req.body.omrConfigs) ?? existingExams.omrConfigs ?? []) : (existingExams.omrConfigs || []),
          extraMarks: req.body.extraMarks !== undefined ? (sanitizeArray(req.body.extraMarks) ?? existingExams.extraMarks ?? []) : (existingExams.extraMarks || []),
          extraMarkTypes: req.body.extraMarkTypes !== undefined ? (sanitizeArray(req.body.extraMarkTypes) ?? existingExams.extraMarkTypes ?? []) : (existingExams.extraMarkTypes || []),
          marksheetConfigs: req.body.marksheetConfigs !== undefined ? (sanitizeArray(req.body.marksheetConfigs) ?? existingExams.marksheetConfigs ?? []) : (existingExams.marksheetConfigs || []),
          generalAbilities: req.body.generalAbilities !== undefined ? (sanitizeArray(req.body.generalAbilities) ?? existingExams.generalAbilities ?? []) : (existingExams.generalAbilities || []),
          gradeScales: req.body.gradeScales !== undefined ? (sanitizeArray(req.body.gradeScales) ?? existingExams.gradeScales ?? []) : (existingExams.gradeScales || []),
          workingDays: req.body.workingDays !== undefined ? (sanitizeArray(req.body.workingDays) ?? existingExams.workingDays ?? []) : (existingExams.workingDays || []),
          promotions: req.body.promotions !== undefined ? (sanitizeArray(req.body.promotions) ?? existingExams.promotions ?? []) : (existingExams.promotions || []),
          cumulativeSheets: req.body.cumulativeSheets !== undefined ? (sanitizeArray(req.body.cumulativeSheets) ?? existingExams.cumulativeSheets ?? []) : (existingExams.cumulativeSheets || []),
          marksEntryStatuses: req.body.marksEntryStatuses !== undefined ? (sanitizeArray(req.body.marksEntryStatuses) ?? existingExams.marksEntryStatuses ?? []) : (existingExams.marksEntryStatuses || []),
          omrTemplates: req.body.omrTemplates !== undefined ? (sanitizeArray(req.body.omrTemplates) ?? existingExams.omrTemplates ?? []) : (existingExams.omrTemplates || []),
          markAdjustments: req.body.markAdjustments !== undefined ? (sanitizeArray(req.body.markAdjustments) ?? existingExams.markAdjustments ?? []) : (existingExams.markAdjustments || []),
        }

        await tx.school.update({
          where: { id: schoolId },
          data: {
            examsData: JSON.stringify(updatedExams),
          } as any,
        })

        return updatedExams
      })

      res.json({
        success: true,
        ...result,
      })
    } catch (err) {
      console.error('[exams] PUT failed:', err instanceof Error ? err.message : err)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  return router
}
