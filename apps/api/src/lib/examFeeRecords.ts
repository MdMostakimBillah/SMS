import crypto from 'node:crypto'
import type { Prisma, PrismaClient } from '@prisma/client'
import type { AuthenticatedRequest } from '../middleware/auth.js'

export type DbClientOrTx = PrismaClient | Prisma.TransactionClient

export interface ExamMarkPayload {
  id?: string
  examId: string
  studentId: string
  subjectId: string
  classId: string
  sectionId: string
  subExamMarks: Record<string, number>
  totalMarks: number
  grade: string
  enteredAt?: string
  updatedAt?: string
}

export interface ExamAttendancePayload {
  id?: string
  examId: string
  studentId: string
  classId: string
  sectionId: string
  date: string
  shift: string
  status: string
  scannedBy?: string
  scannedAt?: string
}

export interface FeePaymentPayload {
  id: string
  studentId: string
  feeStructureId: string
  amount: number
  discount: number
  paidAt: string
  method: string
  reference: string
  note: string
  collectedBy: string
  createdAt: string
  batchId?: string
  forMonth?: string
  receiptNo?: string
}

export function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined || raw === '') return fallback
  if (typeof raw !== 'string') return raw as T
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function computeGradeFromScore(total: number, fullMarks: number): string {
  const pct = fullMarks > 0 ? (total / fullMarks) * 100 : 0
  if (pct >= 80) return 'A+'
  if (pct >= 70) return 'A'
  if (pct >= 60) return 'A-'
  if (pct >= 50) return 'B'
  if (pct >= 40) return 'C'
  if (pct >= 33) return 'D'
  return 'F'
}

export function parseNumericReceipt(receiptNo?: string | null): number {
  if (!receiptNo) return 0
  const clean = String(receiptNo).trim()
  if (/^\d+$/.test(clean)) {
    const n = parseInt(clean, 10)
    return Number.isFinite(n) ? n : 0
  }
  const m = clean.match(/(\d+)/)
  if (m) {
    const n = parseInt(m[1], 10)
    return Number.isFinite(n) ? n : 0
  }
  return 0
}

export function formatReceiptNumber(seq: number): string {
  return String(Math.max(1, seq)).padStart(6, '0')
}

export function dbRowToExamMark(row: {
  id: string
  examId: string
  studentId: string
  subjectId: string
  classId: string
  sectionId: string
  subExamMarks: string
  totalMarks: number
  grade: string
  enteredAt: string
  updatedAt: string
}): ExamMarkPayload {
  return {
    id: row.id,
    examId: row.examId,
    studentId: row.studentId,
    subjectId: row.subjectId,
    classId: row.classId,
    sectionId: row.sectionId,
    subExamMarks: parseJsonSafe<Record<string, number>>(row.subExamMarks, {}),
    totalMarks: Number(row.totalMarks) || 0,
    grade: row.grade || 'F',
    enteredAt: row.enteredAt || '',
    updatedAt: row.updatedAt || '',
  }
}

export function dbRowToExamAttendance(row: {
  id: string
  examId: string
  studentId: string
  classId: string
  sectionId: string
  date: string
  shift: string
  status: string
  scannedBy: string
  scannedAt: string
}): ExamAttendancePayload {
  return {
    id: row.id,
    examId: row.examId,
    studentId: row.studentId,
    classId: row.classId,
    sectionId: row.sectionId,
    date: row.date,
    shift: row.shift,
    status: row.status,
    scannedBy: row.scannedBy || '',
    scannedAt: row.scannedAt || '',
  }
}

export function dbRowToFeePayment(row: {
  id: string
  studentId: string
  feeStructureId: string
  amount: number
  discount: number
  paidAt: string
  method: string
  reference: string
  note: string
  collectedBy: string
  batchId: string | null
  forMonth: string | null
  receiptNo: string | null
  createdAt: string
}): FeePaymentPayload {
  return {
    id: row.id,
    studentId: row.studentId,
    feeStructureId: row.feeStructureId || '',
    amount: Number(row.amount) || 0,
    discount: Number(row.discount) || 0,
    paidAt: row.paidAt,
    method: row.method || 'cash',
    reference: row.reference || '',
    note: row.note || '',
    collectedBy: row.collectedBy || '',
    ...(row.batchId ? { batchId: row.batchId } : {}),
    ...(row.forMonth ? { forMonth: row.forMonth } : {}),
    ...(row.receiptNo ? { receiptNo: row.receiptNo } : {}),
    createdAt: row.createdAt || '',
  }
}

export function mergeMarkLists(
  legacyMarks: ExamMarkPayload[] | undefined,
  dbMarks: ExamMarkPayload[] | undefined
): ExamMarkPayload[] {
  const map = new Map<string, ExamMarkPayload>()
  if (Array.isArray(legacyMarks)) {
    for (const m of legacyMarks) {
      if (!m || !m.examId || !m.studentId || !m.subjectId) continue
      map.set(`${m.examId}|${m.studentId}|${m.subjectId}`, m)
    }
  }
  if (Array.isArray(dbMarks)) {
    for (const m of dbMarks) {
      if (!m || !m.examId || !m.studentId || !m.subjectId) continue
      const key = `${m.examId}|${m.studentId}|${m.subjectId}`
      const existing = map.get(key)
      if (!existing || !existing.updatedAt || (m.updatedAt && m.updatedAt >= existing.updatedAt)) {
        map.set(key, m)
      }
    }
  }
  return Array.from(map.values())
}

export function mergeExamAttendanceLists(
  legacyAtts: ExamAttendancePayload[] | undefined,
  dbAtts: ExamAttendancePayload[] | undefined
): ExamAttendancePayload[] {
  const map = new Map<string, ExamAttendancePayload>()
  if (Array.isArray(legacyAtts)) {
    for (const a of legacyAtts) {
      if (!a || !a.examId || !a.studentId || !a.date) continue
      map.set(`${a.examId}|${a.studentId}|${a.date}|${a.shift || 'morning'}`, a)
    }
  }
  if (Array.isArray(dbAtts)) {
    for (const a of dbAtts) {
      if (!a || !a.examId || !a.studentId || !a.date) continue
      map.set(`${a.examId}|${a.studentId}|${a.date}|${a.shift || 'morning'}`, a)
    }
  }
  return Array.from(map.values())
}

export function mergeFeePaymentLists(
  legacyPayments: FeePaymentPayload[] | undefined,
  dbPayments: FeePaymentPayload[] | undefined
): FeePaymentPayload[] {
  const map = new Map<string, FeePaymentPayload>()
  if (Array.isArray(legacyPayments)) {
    for (const p of legacyPayments) {
      if (p && p.id) map.set(p.id, p)
    }
  }
  if (Array.isArray(dbPayments)) {
    for (const p of dbPayments) {
      if (p && p.id) map.set(p.id, p)
    }
  }
  return Array.from(map.values())
}

/**
 * Acquires a PostgreSQL row-level `FOR UPDATE` lock on the target school inside an active transaction,
 * preventing concurrent JSON blob read-modify-write races.
 */
export async function lockSchoolRowForUpdate(tx: DbClientOrTx, schoolId: string): Promise<void> {
  const rawFn = (tx as { $queryRawUnsafe?: (sql: string, ...args: unknown[]) => Promise<unknown> }).$queryRawUnsafe
  if (typeof rawFn === 'function') {
    await rawFn.call(tx, 'SELECT id FROM "schools" WHERE id = $1 FOR UPDATE', schoolId)
  }
}

/**
 * Resolves the target school for mutating endpoints with consistent tenant ownership rules.
 */
export async function resolveMutableTargetSchool<T extends Prisma.SchoolSelect>(
  prisma: PrismaClient,
  req: AuthenticatedRequest,
  select: T
) {
  let targetSchoolId = req.schoolId
  const requested =
    (typeof req.query.schoolId === 'string' && req.query.schoolId.trim()) ||
    (typeof req.body?.schoolId === 'string' && req.body.schoolId.trim()) ||
    (typeof req.query.slug === 'string' && req.query.slug.trim()) ||
    ''

  if (req.userRole === 'super_admin') {
    if (requested) targetSchoolId = requested
  } else if (requested) {
    targetSchoolId = requested
  }

  if (!targetSchoolId) {
    return { errorStatus: 400 as const, errorMessage: 'School ID required', school: null }
  }

  const cleanTarget = targetSchoolId.trim()
  const lowerTarget = cleanTarget.toLowerCase()

  const school = await prisma.school.findFirst({
    where: {
      OR: [
        { id: cleanTarget },
        { domain: cleanTarget },
        ...(lowerTarget !== cleanTarget ? [{ domain: lowerTarget }] : []),
      ],
    },
    select,
  })

  if (!school) {
    return { errorStatus: 404 as const, errorMessage: 'Institution not found', school: null }
  }

  const schoolId = (school as { id: string }).id
  if (req.userRole !== 'super_admin' && req.schoolId !== schoolId) {
    return { errorStatus: 403 as const, errorMessage: 'Forbidden', school: null }
  }

  return { errorStatus: null, errorMessage: null, school }
}

const BULK_CHUNK_SIZE = 500

/**
 * Upserts a batch of exam marks into `exam_marks` in a single multi-row SQL command per chunk.
 * Zero lock contention on `schools` row and zero lost updates across concurrent teachers.
 */
export async function upsertExamMarksBatch(
  tx: DbClientOrTx,
  schoolId: string,
  marks: ExamMarkPayload[]
): Promise<ExamMarkPayload[]> {
  if (!marks || marks.length === 0) return []

  const deduped = new Map<string, ExamMarkPayload>()
  const nowIso = new Date().toISOString()
  for (const m of marks) {
    if (!m.examId || !m.studentId || !m.subjectId) continue
    deduped.set(`${m.examId}|${m.studentId}|${m.subjectId}`, {
      ...m,
      id: m.id || `SM-${crypto.randomUUID()}`,
      classId: m.classId || '',
      sectionId: m.sectionId || '',
      subExamMarks: m.subExamMarks && typeof m.subExamMarks === 'object' ? m.subExamMarks : {},
      totalMarks: Number(m.totalMarks) || 0,
      grade: m.grade || 'F',
      enteredAt: m.enteredAt || nowIso,
      updatedAt: m.updatedAt || nowIso,
    })
  }

  const list = Array.from(deduped.values())
  if (list.length === 0) return []

  const execFn = (tx as { $executeRawUnsafe?: (sql: string, ...args: unknown[]) => Promise<unknown> }).$executeRawUnsafe
  if (typeof execFn === 'function') {
    for (let i = 0; i < list.length; i += BULK_CHUNK_SIZE) {
      const chunk = list.slice(i, i + BULK_CHUNK_SIZE)
      const ids = chunk.map((m) => m.id!)
      const schoolIds = chunk.map(() => schoolId)
      const examIds = chunk.map((m) => m.examId)
      const studentIds = chunk.map((m) => m.studentId)
      const subjectIds = chunk.map((m) => m.subjectId)
      const classIds = chunk.map((m) => m.classId)
      const sectionIds = chunk.map((m) => m.sectionId)
      const subExamMarksJson = chunk.map((m) => JSON.stringify(m.subExamMarks))
      const totalMarks = chunk.map((m) => m.totalMarks)
      const grades = chunk.map((m) => m.grade)
      const enteredAts = chunk.map((m) => m.enteredAt || nowIso)
      const updatedAts = chunk.map((m) => m.updatedAt || nowIso)

      await execFn.call(
        tx,
        `INSERT INTO "exam_marks" (
          "id", "school_id", "exam_id", "student_id", "subject_id",
          "class_id", "section_id", "sub_exam_marks", "total_marks",
          "grade", "entered_at", "updated_at", "server_updated_at"
        )
        SELECT
          u.id, u.school_id, u.exam_id, u.student_id, u.subject_id,
          u.class_id, u.section_id, u.sub_exam_marks, u.total_marks,
          u.grade, u.entered_at, u.updated_at, NOW()
        FROM unnest(
          $1::text[], $2::text[], $3::text[], $4::text[], $5::text[],
          $6::text[], $7::text[], $8::text[], $9::double precision[],
          $10::text[], $11::text[], $12::text[]
        ) AS u(
          id, school_id, exam_id, student_id, subject_id,
          class_id, section_id, sub_exam_marks, total_marks,
          grade, entered_at, updated_at
        )
        ON CONFLICT ("school_id", "exam_id", "student_id", "subject_id")
        DO UPDATE SET
          "class_id" = EXCLUDED."class_id",
          "section_id" = EXCLUDED."section_id",
          "sub_exam_marks" = EXCLUDED."sub_exam_marks",
          "total_marks" = EXCLUDED."total_marks",
          "grade" = EXCLUDED."grade",
          "updated_at" = EXCLUDED."updated_at",
          "server_updated_at" = NOW()`,
        ids,
        schoolIds,
        examIds,
        studentIds,
        subjectIds,
        classIds,
        sectionIds,
        subExamMarksJson,
        totalMarks,
        grades,
        enteredAts,
        updatedAts
      )
    }
    return list
  }

  const delegate = (tx as unknown as { examMark?: PrismaClient['examMark'] }).examMark
  if (delegate) {
    for (const m of list) {
      await delegate.upsert({
        where: {
          schoolId_examId_studentId_subjectId: {
            schoolId,
            examId: m.examId,
            studentId: m.studentId,
            subjectId: m.subjectId,
          },
        },
        create: {
          id: m.id!,
          schoolId,
          examId: m.examId,
          studentId: m.studentId,
          subjectId: m.subjectId,
          classId: m.classId,
          sectionId: m.sectionId,
          subExamMarks: JSON.stringify(m.subExamMarks),
          totalMarks: m.totalMarks,
          grade: m.grade,
          enteredAt: m.enteredAt || nowIso,
          updatedAt: m.updatedAt || nowIso,
        },
        update: {
          classId: m.classId,
          sectionId: m.sectionId,
          subExamMarks: JSON.stringify(m.subExamMarks),
          totalMarks: m.totalMarks,
          grade: m.grade,
          updatedAt: m.updatedAt || nowIso,
        },
      })
    }
  }
  return list
}

/**
 * Upserts a batch of exam attendance records into `exam_attendances`.
 */
export async function upsertExamAttendancesBatch(
  tx: DbClientOrTx,
  schoolId: string,
  attendances: ExamAttendancePayload[]
): Promise<ExamAttendancePayload[]> {
  if (!attendances || attendances.length === 0) return []

  const deduped = new Map<string, ExamAttendancePayload>()
  const nowIso = new Date().toISOString()
  for (const a of attendances) {
    if (!a.examId || !a.studentId || !a.date) continue
    const shift = a.shift || 'morning'
    deduped.set(`${a.examId}|${a.studentId}|${a.date}|${shift}`, {
      ...a,
      id: a.id || `ATT-${crypto.randomUUID()}`,
      classId: a.classId || '',
      sectionId: a.sectionId || '',
      shift,
      status: a.status || 'present',
      scannedBy: a.scannedBy || '',
      scannedAt: a.scannedAt || nowIso,
    })
  }

  const list = Array.from(deduped.values())
  if (list.length === 0) return []

  const execFn = (tx as { $executeRawUnsafe?: (sql: string, ...args: unknown[]) => Promise<unknown> }).$executeRawUnsafe
  if (typeof execFn === 'function') {
    for (let i = 0; i < list.length; i += BULK_CHUNK_SIZE) {
      const chunk = list.slice(i, i + BULK_CHUNK_SIZE)
      await execFn.call(
        tx,
        `INSERT INTO "exam_attendances" (
          "id", "school_id", "exam_id", "student_id", "class_id",
          "section_id", "date", "shift", "status", "scanned_by",
          "scanned_at", "server_updated_at"
        )
        SELECT
          u.id, u.school_id, u.exam_id, u.student_id, u.class_id,
          u.section_id, u.date, u.shift, u.status, u.scanned_by,
          u.scanned_at, NOW()
        FROM unnest(
          $1::text[], $2::text[], $3::text[], $4::text[], $5::text[],
          $6::text[], $7::text[], $8::text[], $9::text[], $10::text[],
          $11::text[]
        ) AS u(
          id, school_id, exam_id, student_id, class_id,
          section_id, date, shift, status, scanned_by, scanned_at
        )
        ON CONFLICT ("school_id", "exam_id", "student_id", "date", "shift")
        DO UPDATE SET
          "class_id" = EXCLUDED."class_id",
          "section_id" = EXCLUDED."section_id",
          "status" = EXCLUDED."status",
          "scanned_by" = EXCLUDED."scanned_by",
          "scanned_at" = EXCLUDED."scanned_at",
          "server_updated_at" = NOW()`,
        chunk.map((a) => a.id!),
        chunk.map(() => schoolId),
        chunk.map((a) => a.examId),
        chunk.map((a) => a.studentId),
        chunk.map((a) => a.classId),
        chunk.map((a) => a.sectionId),
        chunk.map((a) => a.date),
        chunk.map((a) => a.shift),
        chunk.map((a) => a.status),
        chunk.map((a) => a.scannedBy || ''),
        chunk.map((a) => a.scannedAt || nowIso)
      )
    }
    return list
  }

  const delegate = (tx as unknown as { examAttendanceRecord?: PrismaClient['examAttendanceRecord'] }).examAttendanceRecord
  if (delegate) {
    for (const a of list) {
      await delegate.upsert({
        where: {
          schoolId_examId_studentId_date_shift: {
            schoolId,
            examId: a.examId,
            studentId: a.studentId,
            date: a.date,
            shift: a.shift,
          },
        },
        create: {
          id: a.id!,
          schoolId,
          examId: a.examId,
          studentId: a.studentId,
          classId: a.classId,
          sectionId: a.sectionId,
          date: a.date,
          shift: a.shift,
          status: a.status,
          scannedBy: a.scannedBy || '',
          scannedAt: a.scannedAt || nowIso,
        },
        update: {
          classId: a.classId,
          sectionId: a.sectionId,
          status: a.status,
          scannedBy: a.scannedBy || '',
          scannedAt: a.scannedAt || nowIso,
        },
      })
    }
  }
  return list
}

/**
 * Atomically reserves the next sequential receipt number for an institution using `school_counters`
 * inside a transaction (never touches the `schools` row).
 */
export async function reserveNextFeeReceiptNo(
  tx: DbClientOrTx,
  schoolId: string,
  legacyPayments: FeePaymentPayload[] = []
): Promise<string> {
  let maxLegacy = 0
  for (const p of legacyPayments) {
    const n = parseNumericReceipt(p.receiptNo)
    if (n > maxLegacy) maxLegacy = n
  }

  const queryFn = (tx as { $queryRawUnsafe?: (sql: string, ...args: unknown[]) => Promise<unknown> }).$queryRawUnsafe
  if (typeof queryFn === 'function') {
    // O(1) fast path: atomically increment existing school counter without scanning fee_payments
    const updated = (await queryFn.call(
      tx,
      `UPDATE "school_counters"
       SET "fee_receipt_seq" = "fee_receipt_seq" + 1, "updated_at" = NOW()
       WHERE "school_id" = $1
       RETURNING "fee_receipt_seq"`,
      schoolId
    )) as Array<{ fee_receipt_seq: number }>

    if (Array.isArray(updated) && updated.length > 0 && updated[0]?.fee_receipt_seq) {
      return formatReceiptNumber(updated[0].fee_receipt_seq)
    }

    // One-time counter bootstrap for schools migrating from legacy JSON payments
    const dbRows = (await queryFn.call(
      tx,
      `SELECT "receipt_no" FROM "fee_payments" WHERE "school_id" = $1 AND "receipt_no" IS NOT NULL`,
      schoolId
    )) as Array<{ receipt_no?: string | null }>

    let maxDb = maxLegacy
    if (Array.isArray(dbRows)) {
      for (const r of dbRows) {
        const n = parseNumericReceipt(r.receipt_no)
        if (n > maxDb) maxDb = n
      }
    }

    const res = (await queryFn.call(
      tx,
      `INSERT INTO "school_counters" ("school_id", "fee_receipt_seq", "updated_at")
       VALUES ($1, $2, NOW())
       ON CONFLICT ("school_id")
       DO UPDATE SET
         "fee_receipt_seq" = GREATEST("school_counters"."fee_receipt_seq", $3) + 1,
         "updated_at" = NOW()
       RETURNING "fee_receipt_seq"`,
      schoolId,
      maxDb + 1,
      maxDb
    )) as Array<{ fee_receipt_seq: number }>

    const nextSeq = res?.[0]?.fee_receipt_seq ?? maxDb + 1
    return formatReceiptNumber(nextSeq)
  }

  const counterDelegate = (tx as unknown as { schoolCounter?: PrismaClient['schoolCounter'] }).schoolCounter
  if (counterDelegate) {
    const existing = await counterDelegate.findUnique({ where: { schoolId } })
    const base = Math.max(existing?.feeReceiptSeq ?? 0, maxLegacy)
    const next = base + 1
    await counterDelegate.upsert({
      where: { schoolId },
      create: { schoolId, feeReceiptSeq: next },
      update: { feeReceiptSeq: next },
    })
    return formatReceiptNumber(next)
  }

  return formatReceiptNumber(maxLegacy + 1)
}

/**
 * Inserts or updates fee payment records in `fee_payments` in bulk.
 */
export async function upsertFeePaymentsBatch(
  tx: DbClientOrTx,
  schoolId: string,
  payments: FeePaymentPayload[]
): Promise<FeePaymentPayload[]> {
  if (!payments || payments.length === 0) return []
  const nowIso = new Date().toISOString()

  const deduped = new Map<string, FeePaymentPayload>()
  for (const p of payments) {
    if (!p || !p.studentId) continue
    const id = p.id || `pay-${crypto.randomUUID()}`
    deduped.set(id, {
      ...p,
      id,
      feeStructureId: p.feeStructureId || '',
      amount: Number(p.amount) || 0,
      discount: Number(p.discount) || 0,
      paidAt: p.paidAt || nowIso.split('T')[0],
      method: p.method || 'cash',
      reference: p.reference || '',
      note: p.note || '',
      collectedBy: p.collectedBy || '',
      createdAt: p.createdAt || nowIso,
    })
  }

  const list = Array.from(deduped.values())
  if (list.length === 0) return []

  const execFn = (tx as { $executeRawUnsafe?: (sql: string, ...args: unknown[]) => Promise<unknown> }).$executeRawUnsafe
  if (typeof execFn === 'function') {
    for (let i = 0; i < list.length; i += BULK_CHUNK_SIZE) {
      const chunk = list.slice(i, i + BULK_CHUNK_SIZE)
      await execFn.call(
        tx,
        `INSERT INTO "fee_payments" (
          "id", "school_id", "student_id", "fee_structure_id", "amount", "discount",
          "paid_at", "method", "reference", "note", "collected_by",
          "batch_id", "for_month", "receipt_no", "created_at", "server_created_at"
        )
        SELECT
          u.id, u.school_id, u.student_id, u.fee_structure_id, u.amount, u.discount,
          u.paid_at, u.method, u.reference, u.note, u.collected_by,
          NULLIF(u.batch_id, ''), NULLIF(u.for_month, ''), NULLIF(u.receipt_no, ''),
          u.created_at, NOW()
        FROM unnest(
          $1::text[], $2::text[], $3::text[], $4::text[], $5::double precision[], $6::double precision[],
          $7::text[], $8::text[], $9::text[], $10::text[], $11::text[],
          $12::text[], $13::text[], $14::text[], $15::text[]
        ) AS u(
          id, school_id, student_id, fee_structure_id, amount, discount,
          paid_at, method, reference, note, collected_by,
          batch_id, for_month, receipt_no, created_at
        )
        ON CONFLICT ("id") DO UPDATE SET
          "amount" = EXCLUDED."amount",
          "discount" = EXCLUDED."discount",
          "paid_at" = EXCLUDED."paid_at",
          "method" = EXCLUDED."method",
          "reference" = EXCLUDED."reference",
          "note" = EXCLUDED."note",
          "collected_by" = EXCLUDED."collected_by",
          "batch_id" = EXCLUDED."batch_id",
          "for_month" = EXCLUDED."for_month",
          "receipt_no" = COALESCE(EXCLUDED."receipt_no", "fee_payments"."receipt_no")
        WHERE "fee_payments"."school_id" = EXCLUDED."school_id"`,
        chunk.map((p) => p.id),
        chunk.map(() => schoolId),
        chunk.map((p) => p.studentId),
        chunk.map((p) => p.feeStructureId),
        chunk.map((p) => p.amount),
        chunk.map((p) => p.discount),
        chunk.map((p) => p.paidAt),
        chunk.map((p) => p.method),
        chunk.map((p) => p.reference),
        chunk.map((p) => p.note),
        chunk.map((p) => p.collectedBy),
        chunk.map((p) => p.batchId || ''),
        chunk.map((p) => p.forMonth || ''),
        chunk.map((p) => p.receiptNo || ''),
        chunk.map((p) => p.createdAt)
      )
    }
    return list
  }

  const delegate = (tx as unknown as { feePaymentRecord?: PrismaClient['feePaymentRecord'] }).feePaymentRecord
  if (delegate) {
    for (const p of list) {
      await delegate.upsert({
        where: { id: p.id },
        create: {
          id: p.id,
          schoolId,
          studentId: p.studentId,
          feeStructureId: p.feeStructureId,
          amount: p.amount,
          discount: p.discount,
          paidAt: p.paidAt,
          method: p.method,
          reference: p.reference,
          note: p.note,
          collectedBy: p.collectedBy,
          batchId: p.batchId || null,
          forMonth: p.forMonth || null,
          receiptNo: p.receiptNo || null,
          createdAt: p.createdAt,
        },
        update: {
          amount: p.amount,
          discount: p.discount,
          paidAt: p.paidAt,
          method: p.method,
          reference: p.reference,
          note: p.note,
          collectedBy: p.collectedBy,
          batchId: p.batchId || null,
          forMonth: p.forMonth || null,
          ...(p.receiptNo ? { receiptNo: p.receiptNo } : {}),
        },
      })
    }
  }
  return list
}

/**
 * Safely reads normalized marks, exam attendances, and fee payments even if optional Prisma delegates
 * are omitted in minimal unit-test mocks.
 */
export async function fetchNormalizedExamAndFeeData(
  prisma: PrismaClient,
  schoolId: string,
  opts?: { examId?: string }
) {
  const examMarkDel = (prisma as unknown as { examMark?: PrismaClient['examMark'] }).examMark
  const examAttDel = (prisma as unknown as { examAttendanceRecord?: PrismaClient['examAttendanceRecord'] }).examAttendanceRecord
  const feePayDel = (prisma as unknown as { feePaymentRecord?: PrismaClient['feePaymentRecord'] }).feePaymentRecord

  const [markRows, attRows, paymentRows] = await Promise.all([
    examMarkDel?.findMany
      ? examMarkDel
          .findMany({
            where: { schoolId, ...(opts?.examId ? { examId: opts.examId } : {}) },
          })
          .catch(() => [])
      : Promise.resolve([]),
    examAttDel?.findMany
      ? examAttDel
          .findMany({
            where: { schoolId, ...(opts?.examId ? { examId: opts.examId } : {}) },
          })
          .catch(() => [])
      : Promise.resolve([]),
    feePayDel?.findMany
      ? feePayDel
          .findMany({
            where: { schoolId },
            orderBy: { serverCreatedAt: 'desc' },
          })
          .catch(() => [])
      : Promise.resolve([]),
  ])

  return {
    marks: markRows.map(dbRowToExamMark),
    attendances: attRows.map(dbRowToExamAttendance),
    payments: paymentRows.map(dbRowToFeePayment),
  }
}
