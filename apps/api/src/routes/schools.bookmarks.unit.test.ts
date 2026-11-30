import { describe, it, expect, beforeEach } from 'vitest'
import express from 'express'
import cookieParser from 'cookie-parser'
import jwt from 'jsonwebtoken'
import request from 'supertest'
import type { PrismaClient } from '@prisma/client'
import { schoolRouter } from './schools.js'
import { SESSION_COOKIE, CSRF_COOKIE, CSRF_HEADER } from '../middleware/auth.js'
import { csrfProtection } from '../middleware/csrf.js'

const JWT_SECRET = 'test-schools-bookmarks-jwt-secret-32chars'

function createBookmarksPrismaMock() {
  const sessions = new Map<string, any>()
  const schools = new Map<string, any>()
  const systemConfig = new Map<string, { key: string; value: string }>()

  schools.set('school-1', {
    id: 'school-1',
    name: 'Demo Academy',
    domain: 'demo-academy',
    bookmarksData: '{}',
  })
  schools.set('school-2', {
    id: 'school-2',
    name: 'Other School',
    domain: 'other-school',
    bookmarksData: '{}',
  })

  sessions.set('sess-admin', {
    id: 'sess-admin',
    userId: 'user-admin-1',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 3600_000),
    user: { id: 'user-admin-1', role: 'school_admin', schoolId: 'school-1', isActive: true },
  })
  sessions.set('sess-teacher', {
    id: 'sess-teacher',
    userId: 'user-teacher-1',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 3600_000),
    user: { id: 'user-teacher-1', role: 'teacher', schoolId: 'school-1', isActive: true },
  })
  sessions.set('sess-other', {
    id: 'sess-other',
    userId: 'user-admin-2',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 3600_000),
    user: { id: 'user-admin-2', role: 'school_admin', schoolId: 'school-2', isActive: true },
  })
  sessions.set('sess-super', {
    id: 'sess-super',
    userId: 'user-super',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 3600_000),
    user: { id: 'user-super', role: 'super_admin', schoolId: null, isActive: true },
  })

  const prismaMock = {
    session: {
      findUnique: async ({ where }: any) => sessions.get(where.id) || null,
    },
    school: {
      findFirst: async ({ where }: any) => {
        const ors = where?.OR || []
        for (const s of schools.values()) {
          if (where?.domain?.in && where.domain.in.includes(s.domain)) return s
          for (const cond of ors) {
            if (cond.id && s.id === cond.id) return s
            if (cond.domain && s.domain === cond.domain) return s
          }
        }
        return null
      },
      update: async ({ where, data }: any) => {
        const existing = schools.get(where.id)
        if (!existing) throw new Error('Not found')
        const updated = { ...existing, ...data }
        schools.set(where.id, updated)
        return updated
      },
    },
    systemConfig: {
      findUnique: async ({ where }: any) => systemConfig.get(where.key) || null,
      upsert: async ({ where, create, update }: any) => {
        const cur = systemConfig.get(where.key)
        const next = cur ? { ...cur, ...update } : create
        systemConfig.set(where.key, next)
        return next
      },
    },
  } as unknown as PrismaClient

  return { prismaMock, schools, systemConfig }
}

function makeCookieHeader(sessId: string, csrf = 'csrf-tok-1') {
  const metaMap: Record<string, { userId: string; role: string; schoolId: string | null }> = {
    'sess-admin': { userId: 'user-admin-1', role: 'school_admin', schoolId: 'school-1' },
    'sess-teacher': { userId: 'user-teacher-1', role: 'teacher', schoolId: 'school-1' },
    'sess-other': { userId: 'user-admin-2', role: 'school_admin', schoolId: 'school-2' },
    'sess-super': { userId: 'user-super', role: 'super_admin', schoolId: null },
  }
  const meta = metaMap[sessId]
  const token = jwt.sign(
    { jti: sessId, userId: meta.userId, role: meta.role, schoolId: meta.schoolId },
    JWT_SECRET,
    { expiresIn: '1h' }
  )
  return {
    cookie: `${SESSION_COOKIE}=${token}; ${CSRF_COOKIE}=${csrf}`,
    csrf,
  }
}

describe('Institution Bookmarks Database Endpoints', () => {
  let app: express.Express
  let state: ReturnType<typeof createBookmarksPrismaMock>

  beforeEach(() => {
    state = createBookmarksPrismaMock()
    app = express()
    app.use(express.json())
    app.use(cookieParser())
    app.use('/api', csrfProtection)
    app.use('/api/schools', schoolRouter(state.prismaMock, JWT_SECRET, null))
  })

  it('saves unlimited sanitized bookmarks per user into institution database and isolates tenants', async () => {
    const adminAuth = makeCookieHeader('sess-admin')
    const teacherAuth = makeCookieHeader('sess-teacher')

    const pages = [
      '/i/demo-academy/admin/dashboard/',
      '/i/demo-academy/admin/students/admission',
      '/i/demo-academy/admin/students/id-cards',
      '/i/demo-academy/admin/teachers/all',
      '/i/demo-academy/admin/exams/marksheet',
      '/i/demo-academy/admin/finance?view=dues',
      '/i/demo-academy/admin/store?view=sales',
      '/i/demo-academy/admin/settings?panel=bookmarks',
      'invalid-relative-path',
    ]

    const putRes = await request(app)
      .put('/api/schools/demo-academy/bookmarks')
      .set('Cookie', adminAuth.cookie)
      .set(CSRF_HEADER, adminAuth.csrf)
      .send({ bookmarks: pages, updatedAt: 1700000005000 })

    expect(putRes.status).toBe(200)
    expect(putRes.body.bookmarks).toHaveLength(8)
    expect(putRes.body.bookmarks[0]).toBe('/i/demo-academy/admin/dashboard')
    expect(putRes.body.bookmarks).toContain('/i/demo-academy/admin/finance?view=dues')

    // Teacher in same institution maintains separate user bookmark list
    const tPut = await request(app)
      .put('/api/schools/demo-academy/bookmarks')
      .set('Cookie', teacherAuth.cookie)
      .set(CSRF_HEADER, teacherAuth.csrf)
      .send({ bookmarks: ['/i/demo-academy/teacher/attendance'], updatedAt: 1700000006000 })

    expect(tPut.status).toBe(200)

    const adminGet = await request(app)
      .get('/api/schools/demo-academy/bookmarks')
      .set('Cookie', adminAuth.cookie)
    expect(adminGet.status).toBe(200)
    expect(adminGet.body.bookmarks).toHaveLength(8)

    const teacherGet = await request(app)
      .get('/api/schools/demo-academy/bookmarks')
      .set('Cookie', teacherAuth.cookie)
    expect(teacherGet.status).toBe(200)
    expect(teacherGet.body.bookmarks).toEqual(['/i/demo-academy/teacher/attendance'])
  })

  it('forbids members of another school from reading or writing bookmarks', async () => {
    const otherAuth = makeCookieHeader('sess-other')

    const getRes = await request(app)
      .get('/api/schools/demo-academy/bookmarks')
      .set('Cookie', otherAuth.cookie)
    expect(getRes.status).toBe(403)

    const putRes = await request(app)
      .put('/api/schools/demo-academy/bookmarks')
      .set('Cookie', otherAuth.cookie)
      .set(CSRF_HEADER, otherAuth.csrf)
      .send({ bookmarks: ['/i/demo-academy/admin/dashboard'] })
    expect(putRes.status).toBe(403)
  })

  it('persists super_admin platform bookmarks cleanly via system_config fallback when no platform row exists', async () => {
    const superAuth = makeCookieHeader('sess-super')

    const putRes = await request(app)
      .put('/api/schools/edutech/bookmarks')
      .set('Cookie', superAuth.cookie)
      .set(CSRF_HEADER, superAuth.csrf)
      .send({ bookmarks: ['/super-admin/payments', '/super-admin/schools', '/super-admin/requests'], updatedAt: 1700000009000 })

    expect(putRes.status).toBe(200)
    expect(putRes.body.bookmarks).toEqual(['/super-admin/payments', '/super-admin/schools', '/super-admin/requests'])

    const getRes = await request(app)
      .get('/api/schools/edutech/bookmarks')
      .set('Cookie', superAuth.cookie)
    expect(getRes.status).toBe(200)
    expect(getRes.body.bookmarks).toHaveLength(3)
    expect(getRes.body.updatedAt).toBe(1700000009000)
  })

  it('does not leak another user timestamp onto a fresh account and ignores stale outdated PUTs', async () => {
    const adminAuth = makeCookieHeader('sess-admin')
    const teacherAuth = makeCookieHeader('sess-teacher')

    await request(app)
      .put('/api/schools/demo-academy/bookmarks')
      .set('Cookie', adminAuth.cookie)
      .set(CSRF_HEADER, adminAuth.csrf)
      .send({ bookmarks: ['/i/demo-academy/admin/classes'], updatedAt: 1700000050000 })

    // Fresh user with no saved bookmarks must see updatedAt: 0 (not admin's timestamp)
    const teacherGet = await request(app)
      .get('/api/schools/demo-academy/bookmarks')
      .set('Cookie', teacherAuth.cookie)
    expect(teacherGet.status).toBe(200)
    expect(teacherGet.body.bookmarks).toEqual([])
    expect(teacherGet.body.updatedAt).toBe(0)

    // Stale PUT with older explicit updatedAt does not overwrite newer bookmarks in Provider Cloud
    const stalePut = await request(app)
      .put('/api/schools/demo-academy/bookmarks')
      .set('Cookie', adminAuth.cookie)
      .set(CSRF_HEADER, adminAuth.csrf)
      .send({ bookmarks: ['/i/demo-academy/admin/stale'], updatedAt: 1700000010000 })

    expect(stalePut.status).toBe(200)
    expect(stalePut.body.bookmarks).toEqual(['/i/demo-academy/admin/classes'])
    expect(stalePut.body.updatedAt).toBe(1700000050000)

    // Newer explicit clear overwrites cleanly
    const newerClear = await request(app)
      .put('/api/schools/demo-academy/bookmarks')
      .set('Cookie', adminAuth.cookie)
      .set(CSRF_HEADER, adminAuth.csrf)
      .send({ bookmarks: [], updatedAt: 1700000060000 })
    expect(newerClear.status).toBe(200)
    expect(newerClear.body.bookmarks).toEqual([])
    expect(newerClear.body.updatedAt).toBe(1700000060000)
  })
})
