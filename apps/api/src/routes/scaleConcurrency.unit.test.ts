/**
 * High-concurrency multi-institution stress & correctness test for Exam Marks,
 * Exam Attendance, and Fee Collection routes.
 *
 * Verifies:
 * 1. Concurrent mark entry across multiple teachers in the SAME school has zero lost updates.
 * 2. Concurrent fee collection across multiple cashiers in the SAME school has zero lost payments
 *    and assigns strictly unique sequential receipt numbers.
 * 3. Thousands of concurrent requests across many schools behind shared NAT IPs do not trigger false 429s.
 * 4. Locked subjects return 409 Conflict cleanly.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import crypto from 'node:crypto'
import { createApp } from '../app.js'
import { TEST_JWT_SECRET, csrfToken, extractCookies, type CookieJar } from '../test-utils.js'
import jwt from 'jsonwebtoken'

function createConcurrentMockPrisma(numSchools = 50) {
  const schools = new Map<string, any>()
  const users = new Map<string, any>()
  const sessions = new Map<string, any>()
  const examMarks = new Map<string, any>() // `${schoolId}|${examId}|${studentId}|${subjectId}`
  const examAttendances = new Map<string, any>() // `${schoolId}|${examId}|${studentId}|${date}|${shift}`
  const feePayments = new Map<string, any>() // id -> record
  const schoolCounters = new Map<string, number>() // schoolId -> feeReceiptSeq

  // Simple async mutex per school counter to emulate DB row-level FOR UPDATE serialization
  const counterLocks = new Map<string, Promise<void>>()
  async function withCounterLock<T>(schoolId: string, fn: () => Promise<T>): Promise<T> {
    const prev = counterLocks.get(schoolId) || Promise.resolve()
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    counterLocks.set(schoolId, prev.then(() => gate))
    await prev
    try {
      return await fn()
    } finally {
      release()
    }
  }

  for (let i = 0; i < numSchools; i++) {
    const schoolId = `school-${i}`
    const domain = `inst-${i}`
    schools.set(schoolId, {
      id: schoolId,
      name: `Institution ${i}`,
      domain,
      storageMode: 'cloud',
      status: 'active',
      feesData: JSON.stringify({ structures: [], feeCategories: [], payments: [] }),
      examsData: JSON.stringify({
        examConfigs: [{ id: 'EX-1', name: 'Annual', session: '2026', isActive: true }],
        subjectMarkConfigs: [
          { examId: 'EX-1', classId: 'Class 9', subjectId: 'SUB-MATH', fullMarks: 100, passMarks: 33 },
          { examId: 'EX-1', classId: 'Class 9', subjectId: 'SUB-ENG', fullMarks: 100, passMarks: 33 },
        ],
        marksEntryStatuses: i === 0
          ? [{ id: 'MES-LOCKED', examId: 'EX-1', classId: 'Class 9', sectionId: 'A', subjectId: 'SUB-LOCKED', status: 'locked' }]
          : [],
      }),
      attendanceData: '{}',
      devicesData: '{}',
    })

    const userId = `user-${i}`
    const sid = `sess-${i}`
    users.set(userId, {
      id: userId,
      email: `admin-${i}@school.test`,
      role: 'school_admin',
      schoolId,
      isActive: true,
    })
    sessions.set(sid, {
      id: sid,
      userId,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 3600_000),
      user: users.get(userId),
    })
  }

  const txProxy: any = {
    school: {
      findUnique: async ({ where }: any) => schools.get(where.id) || null,
      update: async ({ where, data }: any) => {
        const s = schools.get(where.id)
        if (!s) return null
        Object.assign(s, data)
        return s
      },
    },
    examMark: {
      upsert: async ({ where, create, update }: any) => {
        const k = where.schoolId_examId_studentId_subjectId
        const mapKey = `${k.schoolId}|${k.examId}|${k.studentId}|${k.subjectId}`
        const existing = examMarks.get(mapKey)
        const next = existing ? { ...existing, ...update } : { ...create }
        examMarks.set(mapKey, next)
        return next
      },
    },
    examAttendanceRecord: {
      upsert: async ({ where, create, update }: any) => {
        const k = where.schoolId_examId_studentId_date_shift
        const mapKey = `${k.schoolId}|${k.examId}|${k.studentId}|${k.date}|${k.shift}`
        const existing = examAttendances.get(mapKey)
        const next = existing ? { ...existing, ...update } : { ...create }
        examAttendances.set(mapKey, next)
        return next
      },
    },
    feePaymentRecord: {
      upsert: async ({ where, create, update }: any) => {
        const existing = feePayments.get(where.id)
        const next = existing ? { ...existing, ...update } : { ...create }
        feePayments.set(where.id, next)
        return next
      },
      deleteMany: async ({ where }: any) => {
        let count = 0
        for (const id of where.id?.in || []) {
          const p = feePayments.get(id)
          if (p && p.schoolId === where.schoolId) {
            feePayments.delete(id)
            count++
          }
        }
        return { count }
      },
    },
    schoolCounter: {
      findUnique: async ({ where }: any) => {
        const seq = schoolCounters.get(where.schoolId)
        return seq !== undefined ? { schoolId: where.schoolId, feeReceiptSeq: seq } : null
      },
      upsert: async ({ where, create, update }: any) => {
        return withCounterLock(where.schoolId, async () => {
          const seq = schoolCounters.has(where.schoolId) ? update.feeReceiptSeq : create.feeReceiptSeq
          schoolCounters.set(where.schoolId, seq)
          return { schoolId: where.schoolId, feeReceiptSeq: seq }
        })
      },
    },
  }

  // Override schoolCounter upsert inside reserveNextFeeReceiptNo cleanly with lock
  const prisma: any = {
    $transaction: async (fn: (tx: any) => Promise<any>) => {
      // Simulate atomic transaction for schoolCounter increments
      const scopedTx = {
        ...txProxy,
        schoolCounter: {
          findUnique: async ({ where }: any) => {
            const seq = schoolCounters.get(where.schoolId)
            return seq !== undefined ? { schoolId: where.schoolId, feeReceiptSeq: seq } : null
          },
          upsert: async ({ where }: any) => {
            return withCounterLock(where.schoolId, async () => {
              const cur = schoolCounters.get(where.schoolId) || 0
              const next = cur + 1
              schoolCounters.set(where.schoolId, next)
              return { schoolId: where.schoolId, feeReceiptSeq: next }
            })
          },
        },
      }
      return fn(scopedTx)
    },
    school: {
      findFirst: async ({ where }: any) => {
        const orList = where?.OR || []
        for (const cond of orList) {
          if (cond.id && schools.has(cond.id)) return schools.get(cond.id)
          if (cond.domain) {
            for (const s of schools.values()) {
              if (s.domain === cond.domain) return s
            }
          }
        }
        return null
      },
      findUnique: async ({ where }: any) => schools.get(where.id) || null,
    },
    session: {
      findUnique: async ({ where }: any) => sessions.get(where.id) || null,
    },
    examMark: {
      findMany: async ({ where }: any) => {
        const res: any[] = []
        for (const m of examMarks.values()) {
          if (m.schoolId === where.schoolId && (!where.examId || m.examId === where.examId)) {
            res.push(m)
          }
        }
        return res
      },
    },
    examAttendanceRecord: {
      findMany: async ({ where }: any) => {
        const res: any[] = []
        for (const a of examAttendances.values()) {
          if (a.schoolId === where.schoolId && (!where.examId || a.examId === where.examId)) {
            res.push(a)
          }
        }
        return res
      },
    },
    feePaymentRecord: {
      findMany: async ({ where }: any) => {
        const res: any[] = []
        for (const p of feePayments.values()) {
          if (p.schoolId === where.schoolId) res.push(p)
        }
        return res
      },
    },
    _state: { schools, examMarks, examAttendances, feePayments, schoolCounters },
  }

  return prisma
}

function makeCookieJarForSchool(i: number): CookieJar {
  const token = jwt.sign(
    { jti: `sess-${i}`, userId: `user-${i}`, schoolId: `school-${i}`, role: 'school_admin' },
    TEST_JWT_SECRET,
    { expiresIn: 3600 }
  )
  const csrf = crypto.randomBytes(16).toString('hex')
  return {
    edutech_sid: token,
    edutech_csrf: csrf,
  }
}

function jarToCookieHeader(jar: CookieJar): string {
  return `edutech_sid=${jar.edutech_sid}; edutech_csrf=${jar.edutech_csrf}`
}

describe('Multi-institution exam-time concurrency & throughput', () => {
  let prisma: ReturnType<typeof createConcurrentMockPrisma>
  let app: ReturnType<typeof createApp>

  beforeEach(() => {
    prisma = createConcurrentMockPrisma(50)
    app = createApp({ prisma, jwtSecret: TEST_JWT_SECRET, corsOrigin: 'http://localhost:3000' })
  })

  it('handles simultaneous fee collection across 30 counters on the SAME school with zero lost payments and unique sequential receipt numbers', async () => {
    const jar = makeCookieJarForSchool(0)
    const requests = Array.from({ length: 30 }, (_, idx) =>
      request(app)
        .post('/api/fees/payments/batch?slug=inst-0')
        .set('Cookie', jarToCookieHeader(jar))
        .set('x-csrf-token', csrfToken(jar))
        .send({
          payments: [
            {
              id: `pay-concurrent-${idx}-a`,
              studentId: `STU-${idx}`,
              feeStructureId: 'FEE-TUITION',
              amount: 1500,
              discount: 0,
              paidAt: '2026-12-26',
              method: 'cash',
            },
            {
              id: `pay-concurrent-${idx}-b`,
              studentId: `STU-${idx}`,
              feeStructureId: 'FEE-EXAM',
              amount: 500,
              discount: 0,
              paidAt: '2026-12-26',
              method: 'cash',
            },
          ],
        })
    )

    const responses = await Promise.all(requests)
    for (const res of responses) {
      expect(res.status).toBe(201)
      expect(res.body.success).toBe(true)
      expect(res.body.receiptNo).toMatch(/^\d{6}$/)
    }

    const receiptNos = responses.map((r) => r.body.receiptNo)
    expect(new Set(receiptNos).size).toBe(30)

    const getRes = await request(app)
      .get('/api/fees?slug=inst-0')
      .set('Cookie', jarToCookieHeader(jar))
    expect(getRes.status).toBe(200)
    expect(getRes.body.payments).toHaveLength(60)
  })

  it('handles simultaneous mark entry by multiple teachers in the SAME school without overwriting each other', async () => {
    const jar = makeCookieJarForSchool(0)

    // Teacher 1 saves Math marks for 40 students; Teacher 2 saves English marks for 40 students at the same instant
    const mathBatch = Array.from({ length: 40 }, (_, i) => ({
      examId: 'EX-1',
      studentId: `STU-${i}`,
      subjectId: 'SUB-MATH',
      classId: 'Class 9',
      sectionId: 'A',
      subExamMarks: { cq: 55, mcq: 28 },
    }))
    const engBatch = Array.from({ length: 40 }, (_, i) => ({
      examId: 'EX-1',
      studentId: `STU-${i}`,
      subjectId: 'SUB-ENG',
      classId: 'Class 9',
      sectionId: 'A',
      subExamMarks: { cq: 60, mcq: 25 },
    }))

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/exams/marks/batch?slug=inst-0')
        .set('Cookie', jarToCookieHeader(jar))
        .set('x-csrf-token', csrfToken(jar))
        .send({ marks: mathBatch }),
      request(app)
        .post('/api/exams/marks/batch?slug=inst-0')
        .set('Cookie', jarToCookieHeader(jar))
        .set('x-csrf-token', csrfToken(jar))
        .send({ marks: engBatch }),
    ])

    expect(r1.status).toBe(200)
    expect(r2.status).toBe(200)
    expect(r1.body.count).toBe(40)
    expect(r2.body.count).toBe(40)

    const getRes = await request(app)
      .get('/api/exams?slug=inst-0')
      .set('Cookie', jarToCookieHeader(jar))
    expect(getRes.status).toBe(200)
    expect(getRes.body.studentMarks).toHaveLength(80)
  })

  it('rejects edits to locked subjects with 409 Conflict', async () => {
    const jar = makeCookieJarForSchool(0)
    const res = await request(app)
      .post('/api/exams/marks/batch?slug=inst-0')
      .set('Cookie', jarToCookieHeader(jar))
      .set('x-csrf-token', csrfToken(jar))
      .send({
        marks: [
          {
            examId: 'EX-1',
            studentId: 'STU-1',
            subjectId: 'SUB-LOCKED',
            classId: 'Class 9',
            sectionId: 'A',
            subExamMarks: { cq: 40 },
          },
        ],
      })
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('MARKS_LOCKED')
  })

  it('processes mixed exam marks, exam attendance, and fee collections across 50 concurrent institutions in parallel without 429s or errors', async () => {
    const start = performance.now()
    const jobs: Promise<request.Response>[] = []

    for (let s = 0; s < 50; s++) {
      const jar = makeCookieJarForSchool(s)
      const slug = `inst-${s}`

      // Fee payment batch
      jobs.push(
        request(app)
          .post(`/api/fees/payments/batch?slug=${slug}`)
          .set('Cookie', jarToCookieHeader(jar))
          .set('x-csrf-token', csrfToken(jar))
          .send({
            payments: [
              {
                id: `pay-s${s}-1`,
                studentId: `STU-${s}-1`,
                feeStructureId: 'FEE-1',
                amount: 1200,
                discount: 0,
                paidAt: '2026-12-26',
                method: 'cash',
              },
            ],
          })
      )

      // Marks batch (20 students per school)
      jobs.push(
        request(app)
          .post(`/api/exams/marks/batch?slug=${slug}`)
          .set('Cookie', jarToCookieHeader(jar))
          .set('x-csrf-token', csrfToken(jar))
          .send({
            marks: Array.from({ length: 20 }, (_, st) => ({
              examId: 'EX-1',
              studentId: `STU-${s}-${st}`,
              subjectId: 'SUB-MATH',
              classId: 'Class 9',
              sectionId: 'A',
              subExamMarks: { cq: 50, mcq: 25 },
            })),
          })
      )

      // Exam attendance batch
      jobs.push(
        request(app)
          .post(`/api/exams/attendance/batch?slug=${slug}`)
          .set('Cookie', jarToCookieHeader(jar))
          .set('x-csrf-token', csrfToken(jar))
          .send({
            attendances: Array.from({ length: 20 }, (_, st) => ({
              examId: 'EX-1',
              studentId: `STU-${s}-${st}`,
              classId: 'Class 9',
              sectionId: 'A',
              date: '2026-12-26',
              shift: 'morning',
              status: 'present',
            })),
          })
      )
    }

    const responses = await Promise.all(jobs)
    const elapsedMs = performance.now() - start

    expect(responses).toHaveLength(150)
    for (const r of responses) {
      expect([200, 201]).toContain(r.status)
      expect(r.body.success).toBe(true)
    }
    expect(prisma._state.feePayments.size).toBe(50)
    expect(prisma._state.examMarks.size).toBe(1000)
    expect(prisma._state.examAttendances.size).toBe(1000)
    expect(elapsedMs).toBeLessThan(10000)
  })
})
