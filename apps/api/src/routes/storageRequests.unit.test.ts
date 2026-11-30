import { describe, it, expect, beforeEach } from 'vitest'
import express from 'express'
import cookieParser from 'cookie-parser'
import jwt from 'jsonwebtoken'
import request from 'supertest'
import { Readable } from 'node:stream'
import type { PrismaClient } from '@prisma/client'
import { storageRequestsRouter } from './storageRequests.js'
import { schoolRouter } from './schools.js'
import { SESSION_COOKIE, CSRF_COOKIE, CSRF_HEADER } from '../middleware/auth.js'
import { csrfProtection } from '../middleware/csrf.js'
import type { MediaStorage } from '../storage.js'

const JWT_SECRET = 'test-storage-requests-jwt-secret-32chars'

const PNG_1X1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

class FakeMediaStorage implements MediaStorage {
  objects = new Map<string, { body: Buffer; mime: string }>()
  async put(objectKey: string, body: Buffer, contentType: string): Promise<void> {
    this.objects.set(objectKey, { body, mime: contentType })
  }
  async getStream(objectKey: string): Promise<Readable> {
    const item = this.objects.get(objectKey)
    if (!item) throw new Error(`Missing key: ${objectKey}`)
    return Readable.from(item.body)
  }
  async delete(objectKey: string): Promise<void> {
    this.objects.delete(objectKey)
  }
  async presignGet(objectKey: string): Promise<string> {
    return `https://fake-r2.local/${encodeURIComponent(objectKey)}`
  }
}

function createInMemoryStoragePrisma() {
  const sessions = new Map<string, any>()
  const users = new Map<string, any>()
  const schools = new Map<string, any>()
  const students = new Map<string, any>()
  const teachers = new Map<string, any>()
  const departments = new Map<string, any>()
  const subjects = new Map<string, any>()
  const designations = new Map<string, any>()
  const notices = new Map<string, any>()
  const noticeCategories = new Map<string, any>()
  const mediaObjects = new Map<string, any>()
  const storageSwitchRequests = new Map<string, any>()

  users.set('user-super', {
    id: 'user-super',
    role: 'super_admin',
    schoolId: null,
    name: 'Super Admin',
    email: 'super@edutech.test',
    isActive: true,
  })
  users.set('user-s1', {
    id: 'user-s1',
    role: 'school_admin',
    schoolId: 'school-1',
    name: 'School One Admin',
    email: 'admin1@school.test',
    isActive: true,
  })
  users.set('user-s2', {
    id: 'user-s2',
    role: 'school_admin',
    schoolId: 'school-2',
    name: 'School Two Admin',
    email: 'admin2@school.test',
    isActive: true,
  })

  sessions.set('sess-super', {
    id: 'sess-super',
    userId: 'user-super',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 3600_000),
    user: users.get('user-super'),
  })
  sessions.set('sess-s1', {
    id: 'sess-s1',
    userId: 'user-s1',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 3600_000),
    user: users.get('user-s1'),
  })
  sessions.set('sess-s2', {
    id: 'sess-s2',
    userId: 'user-s2',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 3600_000),
    user: users.get('user-s2'),
  })

  const makeSchool = (overrides: Record<string, unknown>) => ({
    id: 'school-default',
    name: 'School',
    nameBn: 'স্কুল',
    domain: 'school',
    brandName: 'School',
    brandColor: '#6366f1',
    logo: null,
    banner: null,
    bannerPosition: '{"x":0,"y":0}',
    motto: '',
    mottoBn: '',
    eiin: '100100',
    website: '',
    address: '',
    addressBn: '',
    phone: '',
    email: '',
    sessions: '["2025-26"]',
    breaks: '[]',
    startTime: '07:30',
    endTime: '14:30',
    storageMode: 'cloud',
    serverUrl: '',
    folderName: '',
    classesData: '[]',
    routinesData: '[]',
    feesData: '{}',
    storeData: '{}',
    transportData: '{}',
    hostelData: '{}',
    othersIncomeData: '{}',
    expensesData: '{}',
    hrData: '{}',
    examsData: '{}',
    syllabusData: '{}',
    assignmentsData: '{}',
    onlineData: '[]',
    attendanceData: '{}',
    devicesData: '{}',
    libraryData: '{}',
    notificationsData: '[]',
    bookmarksData: '{}',
    status: 'active',
    plan: 'standard',
    expiresAt: null,
    maxStudents: 500,
    maxTeachers: 50,
    paymentStatus: 'paid',
    billingCycle: 'monthly',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  })

  schools.set(
    'platform-1',
    makeSchool({ id: 'platform-1', name: 'EduTech Platform', domain: 'edutech', storageMode: 'cloud' })
  )
  schools.set(
    'school-1',
    makeSchool({ id: 'school-1', name: 'Sunrise Academy', domain: 'sunrise', storageMode: 'local_computer' })
  )
  schools.set(
    'school-2',
    makeSchool({
      id: 'school-2',
      name: 'Delta Model School',
      domain: 'delta',
      storageMode: 'cloud',
      logo: '/api/media/public/media-logo-s2',
      feesData: JSON.stringify({ structures: [{ id: 'fee-1', title: 'Tuition' }] }),
      classesData: JSON.stringify([{ id: 'cls-1', name: 'Class 6' }]),
      bookmarksData: JSON.stringify({
        byUser: { 'user-s2': { bookmarks: ['/i/delta/admin/classes?view=routine'], updatedAt: 1700000001000 } },
        updatedAt: 1700000001000,
      }),
    })
  )

  // Helper to apply Prisma select projections cleanly when specified
  function project(row: any, select?: Record<string, any>) {
    if (!row) return null
    if (!select) return { ...row }
    const out: Record<string, any> = {}
    for (const [k, v] of Object.entries(select)) {
      if (v && k !== 'subjects') out[k] = row[k]
    }
    return out
  }

  function mapOps(map: Map<string, any>) {
    return {
      count: async ({ where }: any = {}) =>
        Array.from(map.values()).filter((r) => !where?.schoolId || r.schoolId === where.schoolId).length,
      findMany: async ({ where }: any = {}) =>
        Array.from(map.values()).filter((r) => {
          if (where?.schoolId && r.schoolId !== where.schoolId) return false
          if (where?.deletedAt === null && r.deletedAt !== null) return false
          return true
        }),
      findFirst: async ({ where }: any = {}) =>
        Array.from(map.values()).find(
          (r) => (!where?.id || r.id === where.id) && (!where?.schoolId || r.schoolId === where.schoolId)
        ) ?? null,
      findUnique: async ({ where }: any = {}) => map.get(where?.id) ?? null,
      create: async ({ data }: any) => {
        const rec = { ...data, id: data.id || `id-${map.size + 1}`, createdAt: new Date(), updatedAt: new Date() }
        map.set(rec.id, rec)
        return rec
      },
      update: async ({ where, data }: any) => {
        const prev = map.get(where.id)
        const next = { ...prev, ...data, updatedAt: new Date() }
        map.set(where.id, next)
        return next
      },
      upsert: async ({ where, create, update }: any) => {
        const compoundName = where?.name_schoolId
        const compoundLocal = where?.schoolId_localId
        const existing = Array.from(map.values()).find((r) => {
          if (compoundName) return r.name === compoundName.name && r.schoolId === compoundName.schoolId
          if (compoundLocal) return r.localId === compoundLocal.localId && r.schoolId === compoundLocal.schoolId
          return false
        })
        if (existing) {
          const next = { ...existing, ...update, updatedAt: new Date() }
          map.set(existing.id, next)
          return next
        }
        const rec = { ...create, id: create.id || `id-${map.size + 1}` }
        map.set(rec.id, rec)
        return rec
      },
      deleteMany: async ({ where }: any = {}) => {
        let count = 0
        for (const [k, v] of map.entries()) {
          if (!where?.schoolId || v.schoolId === where.schoolId) {
            map.delete(k)
            count++
          }
        }
        return { count }
      },
    }
  }

  const txObj: any = {
    school: {
      findUnique: async ({ where, select }: any) => project(schools.get(where.id), select),
      findFirst: async ({ where, select }: any) => {
        const match = Array.from(schools.values()).find((s) => {
          if (where?.OR) {
            return where.OR.some((cond: any) => (cond.id && s.id === cond.id) || (cond.domain && s.domain === cond.domain))
          }
          return true
        })
        return project(match, select)
      },
      update: async ({ where, data }: any) => {
        const prev = schools.get(where.id)
        const next = { ...prev, ...data, updatedAt: new Date() }
        schools.set(where.id, next)
        return next
      },
    },
    student: mapOps(students),
    teacher: mapOps(teachers),
    department: mapOps(departments),
    subject: mapOps(subjects),
    designation: mapOps(designations),
    notice: mapOps(notices),
    noticeCategory: mapOps(noticeCategories),
    mediaObject: {
      ...mapOps(mediaObjects),
      aggregate: async ({ where }: any = {}) => {
        const list = Array.from(mediaObjects.values()).filter(
          (m) => m.schoolId === where?.schoolId && (where?.deletedAt !== null || m.deletedAt === null)
        )
        return {
          _sum: { sizeBytes: list.reduce((a, b) => a + (b.sizeBytes || 0), 0) },
          _count: { id: list.length },
        }
      },
    },
    storageSwitchRequest: {
      findFirst: async ({ where }: any = {}) =>
        Array.from(storageSwitchRequests.values()).find((r) => {
          if (where?.schoolId && r.schoolId !== where.schoolId) return false
          if (where?.status?.in && !where.status.in.includes(r.status)) return false
          return true
        }) ?? null,
      findUnique: async ({ where }: any) => storageSwitchRequests.get(where.id) ?? null,
      findMany: async ({ where }: any = {}) =>
        Array.from(storageSwitchRequests.values())
          .filter((r) => {
            if (where?.schoolId && r.schoolId !== where.schoolId) return false
            if (where?.status && r.status !== where.status) return false
            return true
          })
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
      create: async ({ data, select }: any) => {
        const rec = {
          ...data,
          id: data.id || `req-${storageSwitchRequests.size + 1}`,
          createdAt: new Date(),
          updatedAt: new Date(),
        }
        storageSwitchRequests.set(rec.id, rec)
        return project(rec, select)
      },
      update: async ({ where, data, select }: any) => {
        const prev = storageSwitchRequests.get(where.id)
        const next = { ...prev, ...data, updatedAt: new Date() }
        storageSwitchRequests.set(where.id, next)
        return project(next, select)
      },
    },
    user: {
      findUnique: async ({ where }: any) => users.get(where.id) ?? null,
    },
    session: {
      findUnique: async ({ where }: any) => sessions.get(where.id) ?? null,
    },
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(txObj),
  }

  return {
    prismaMock: txObj as PrismaClient,
    schools,
    students,
    teachers,
    notices,
    mediaObjects,
    storageSwitchRequests,
  }
}

function authCookies(userId: string, jti: string, role: string, schoolId: string | null) {
  const token = jwt.sign({ userId, jti, role, schoolId }, JWT_SECRET, { expiresIn: '1h' })
  const csrf = 'test-csrf-storage-token-123'
  return {
    cookieHeader: `${SESSION_COOKIE}=${token}; ${CSRF_COOKIE}=${csrf}`,
    csrf,
  }
}

describe('Storage Switch Requests & Cloud Cleanup API', () => {
  let app: express.Express
  let storage: FakeMediaStorage
  let state: ReturnType<typeof createInMemoryStoragePrisma>

  beforeEach(() => {
    storage = new FakeMediaStorage()
    state = createInMemoryStoragePrisma()
    app = express()
    app.use('/api/storage-requests', express.json({ limit: '50mb' }))
    app.use(express.json())
    app.use(cookieParser())
    app.use('/api', csrfProtection)
    app.use('/api/storage-requests', storageRequestsRouter(state.prismaMock, JWT_SECRET, storage))
    app.use('/api/schools', schoolRouter(state.prismaMock, JWT_SECRET, storage))
  })

  it('blocks direct PATCH /api/schools/:id storageMode changes from school_admin', async () => {
    const auth = authCookies('user-s1', 'sess-s1', 'school_admin', 'school-1')
    const res = await request(app)
      .patch('/api/schools/school-1')
      .set('Cookie', auth.cookieHeader)
      .set(CSRF_HEADER, auth.csrf)
      .send({ storageMode: 'cloud' })

    expect(res.status).toBe(403)
    expect(res.body.code).toBe('STORAGE_SWITCH_APPROVAL_REQUIRED')
    expect(state.schools.get('school-1').storageMode).toBe('local_computer')
  })

  it('migrates staged Local PC snapshot to Cloud + R2 when Super Admin approves', async () => {
    const s1Auth = authCookies('user-s1', 'sess-s1', 'school_admin', 'school-1')
    const saAuth = authCookies('user-super', 'sess-super', 'super_admin', null)

    const createRes = await request(app)
      .post('/api/storage-requests')
      .set('Cookie', s1Auth.cookieHeader)
      .set(CSRF_HEADER, s1Auth.csrf)
      .send({
        toMode: 'cloud',
        reason: 'Upgrade to managed cloud',
        localSummary: { students: 1, teachers: 1, notices: 1, mediaCount: 2 },
        stagedSnapshot: {
          stores: {
            'edutech-classes': {
              state: {
                classes: [{ id: 'cls-1', name: 'Class 1' }],
                routines: [],
                institution: { name: 'Sunrise Academy', logo: PNG_1X1 },
              },
            },
            'edutech-admissions': {
              state: {
                students: [{ id: 'stu-1', nameEn: 'Rahim', photo: PNG_1X1, active: true }],
              },
            },
            'edutech-teachers': {
              state: {
                teachers: [{ id: 'tch-1', nameEn: 'Karim' }],
                departments: [{ id: 'dep-1', name: 'Science' }],
              },
            },
            'edutech-notices': {
              state: {
                notices: [{ id: 'nt-1', title: 'Exam Schedule', content: 'Monday 9 AM' }],
              },
            },
          },
        },
      })

    expect(createRes.status).toBe(201)
    expect(createRes.body.request.hasStagedSnapshot).toBe(true)

    // Super admin sees request notification on platform school
    const platformNotifs = JSON.parse(state.schools.get('platform-1').notificationsData)
    expect(platformNotifs[0].link).toBe('/super-admin/requests')

    // Super admin approves -> snapshot imported, storageMode becomes 'cloud', staging wiped
    const approveRes = await request(app)
      .post(`/api/storage-requests/${createRes.body.request.id}/approve`)
      .set('Cookie', saAuth.cookieHeader)
      .set(CSRF_HEADER, saAuth.csrf)
      .send({ reviewNote: 'Approved migration' })

    expect(approveRes.status).toBe(200)
    expect(approveRes.body.request.status).toBe('completed')
    expect(state.schools.get('school-1').storageMode).toBe('cloud')
    expect(state.students.size).toBe(1)
    expect(state.teachers.size).toBe(1)
    expect(state.notices.size).toBe(1)
    expect(storage.objects.size).toBe(2) // logo + student photo uploaded to R2
    expect(state.storageSwitchRequests.get(createRes.body.request.id).stagedSnapshot).toBeNull()
  })

  it('executes two-phase Cloud -> Local PC transfer and frees all Cloud rows and R2 files', async () => {
    // Seed school-2 with Cloud DB rows + R2 media files
    state.students.set('s2-stu', { id: 's2-stu', schoolId: 'school-2', nameEn: 'Amina', photo: '/api/media/media-stu-s2', active: true })
    state.teachers.set('s2-tch', { id: 's2-tch', schoolId: 'school-2', nameEn: 'Tariq', photo: null, signature: null, salary: null, bonus: null, overtime: null, festivalBonus: null, subjectIds: [] })
    state.notices.set('s2-nt', { id: 's2-nt', schoolId: 'school-2', title: 'Holiday Notice', content: 'Closed Friday' })
    state.mediaObjects.set('media-logo-s2', {
      id: 'media-logo-s2',
      schoolId: 'school-2',
      category: 'institution_logo',
      objectKey: 'schools/school-2/logo.png',
      mimeType: 'image/png',
      sizeBytes: 120,
      deletedAt: null,
    })
    state.mediaObjects.set('media-stu-s2', {
      id: 'media-stu-s2',
      schoolId: 'school-2',
      category: 'student_photo',
      objectKey: 'schools/school-2/student.png',
      mimeType: 'image/png',
      sizeBytes: 240,
      deletedAt: null,
    })
    await storage.put('schools/school-2/logo.png', Buffer.from('logo-bytes'), 'image/png')
    await storage.put('schools/school-2/student.png', Buffer.from('student-bytes'), 'image/png')

    const s2Auth = authCookies('user-s2', 'sess-s2', 'school_admin', 'school-2')
    const s1Auth = authCookies('user-s1', 'sess-s1', 'school_admin', 'school-1')
    const saAuth = authCookies('user-super', 'sess-super', 'super_admin', null)

    // 1. School 2 submits switch to Local PC
    const reqRes = await request(app)
      .post('/api/storage-requests')
      .set('Cookie', s2Auth.cookieHeader)
      .set(CSRF_HEADER, s2Auth.csrf)
      .send({ toMode: 'local_computer', reason: 'Move offline to PC', folderName: 'DeltaVault' })

    expect(reqRes.status).toBe(201)
    const requestId = reqRes.body.request.id

    // Cross-tenant access blocked
    const crossRes = await request(app)
      .get(`/api/storage-requests/${requestId}/cloud-export`)
      .set('Cookie', s1Auth.cookieHeader)
    expect(crossRes.status).toBe(404)

    // Cannot pull export before Super Admin approval
    const earlyExport = await request(app)
      .get(`/api/storage-requests/${requestId}/cloud-export`)
      .set('Cookie', s2Auth.cookieHeader)
    expect(earlyExport.status).toBe(403)

    // 2. Super Admin approves -> becomes 'approved_awaiting_local_pull' WITHOUT wiping Cloud yet
    const approveRes = await request(app)
      .post(`/api/storage-requests/${requestId}/approve`)
      .set('Cookie', saAuth.cookieHeader)
      .set(CSRF_HEADER, saAuth.csrf)
      .send({})

    expect(approveRes.status).toBe(200)
    expect(approveRes.body.request.status).toBe('approved_awaiting_local_pull')
    expect(state.students.size).toBe(1) // Still preserved safely until Local PC pulls
    expect(storage.objects.size).toBe(2)

    // 3. School 2 pulls full Cloud export (R2 media resolved inline as data: URLs!)
    const exportRes = await request(app)
      .get(`/api/storage-requests/${requestId}/cloud-export`)
      .set('Cookie', s2Auth.cookieHeader)

    expect(exportRes.status).toBe(200)
    expect(exportRes.body.stores['edutech-admissions'].state.students[0].photo).toMatch(/^data:image\/png;base64,/)
    expect(exportRes.body.stores['edutech-classes'].state.institution.logo).toMatch(/^data:image\/png;base64,/)
    expect(exportRes.body.stores['edutech-fees'].state.structures).toHaveLength(1)
    expect(exportRes.body.stores['edutech-bookmarks'].state.byUser['user-s2'].bookmarks).toEqual([
      '/i/delta/admin/classes?view=routine',
    ])

    // 4. School 2 finalizes -> Cloud rows & R2 objects purged (0 B remaining), while per-account bookmarks stay preserved
    const finRes = await request(app)
      .post(`/api/storage-requests/${requestId}/finalize-local`)
      .set('Cookie', s2Auth.cookieHeader)
      .set(CSRF_HEADER, s2Auth.csrf)
      .send({ folderName: 'DeltaVault', verifiedCounts: { students: 1 } })

    expect(finRes.status).toBe(200)
    expect(finRes.body.cleanupSummary.freedBytes).toBe(360)
    expect(finRes.body.cleanupSummary.deletedMediaCount).toBe(2)
    expect(state.schools.get('school-2').storageMode).toBe('local_computer')
    expect(state.schools.get('school-2').feesData).toBe('{}')
    expect(state.schools.get('school-2').classesData).toBe('[]')
    expect(state.schools.get('school-2').logo).toBeNull()
    expect(JSON.parse(state.schools.get('school-2').bookmarksData).byUser['user-s2'].bookmarks).toEqual([
      '/i/delta/admin/classes?view=routine',
    ])
    expect(state.students.size).toBe(0)
    expect(state.teachers.size).toBe(0)
    expect(state.notices.size).toBe(0)
    expect(state.mediaObjects.size).toBe(0)
    expect(storage.objects.size).toBe(0)
  })
})
