import { describe, it, expect, beforeEach } from 'vitest'
import express from 'express'
import cookieParser from 'cookie-parser'
import jwt from 'jsonwebtoken'
import request from 'supertest'
import type { PrismaClient } from '@prisma/client'
import { authRouter } from './auth.js'
import { SESSION_COOKIE, CSRF_COOKIE, CSRF_HEADER } from '../middleware/auth.js'
import { csrfProtection } from '../middleware/csrf.js'

const JWT_SECRET = 'test-auth-theme-account-sync-secret-32c'

function createThemePrismaMock() {
  const school = {
    id: 'school-msc-1',
    name: 'MSC College',
    domain: 'msc',
    status: 'active',
    expiresAt: null,
    storageMode: 'cloud',
  }

  const usersById = new Map<string, any>([
    [
      'user-student-1',
      {
        id: 'user-student-1',
        email: 'student1@msc.edu',
        name: 'Student One',
        role: 'student',
        schoolId: school.id,
        school,
        avatar: null,
        isActive: true,
        theme: null,
        themeUpdatedAt: 0,
      },
    ],
    [
      'user-teacher-1',
      {
        id: 'user-teacher-1',
        email: 'teacher1@msc.edu',
        name: 'Teacher One',
        role: 'teacher',
        schoolId: school.id,
        school,
        avatar: null,
        isActive: true,
        theme: null,
        themeUpdatedAt: 0,
      },
    ],
    [
      'user-admin-1',
      {
        id: 'user-admin-1',
        email: 'admin@msc.edu',
        name: 'Admin One',
        role: 'school_admin',
        schoolId: school.id,
        school,
        avatar: null,
        isActive: true,
        theme: null,
        themeUpdatedAt: 0,
      },
    ],
  ])

  const sessions = new Map<string, any>([
    [
      'sess-student',
      {
        id: 'sess-student',
        userId: 'user-student-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 3600_000),
        user: { id: 'user-student-1', role: 'student', schoolId: school.id, isActive: true },
      },
    ],
    [
      'sess-teacher',
      {
        id: 'sess-teacher',
        userId: 'user-teacher-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 3600_000),
        user: { id: 'user-teacher-1', role: 'teacher', schoolId: school.id, isActive: true },
      },
    ],
    [
      'sess-admin',
      {
        id: 'sess-admin',
        userId: 'user-admin-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 3600_000),
        user: { id: 'user-admin-1', role: 'school_admin', schoolId: school.id, isActive: true },
      },
    ],
  ])

  const prismaMock = {
    session: {
      findUnique: async ({ where }: any) => sessions.get(where.id) || null,
    },
    user: {
      findUnique: async ({ where }: any) => {
        if (where?.id) return usersById.get(where.id) || null
        for (const u of usersById.values()) {
          if (u.email === where?.email) return u
        }
        return null
      },
      update: async ({ where, data }: any) => {
        const u = usersById.get(where.id)
        if (!u) throw new Error('User not found')
        Object.assign(u, data)
        return u
      },
    },
    teacher: {
      findFirst: async () => null,
    },
    mediaObject: {
      aggregate: async () => ({ _sum: { sizeBytes: 0 }, _count: { id: 0 } }),
    },
  } as unknown as PrismaClient

  return { prismaMock, usersById }
}

function makeAuthHeaders(sessionId: string, userId: string, role: string, csrf = 'csrf-theme-token') {
  const token = jwt.sign(
    { jti: sessionId, userId, schoolId: 'school-msc-1', role },
    JWT_SECRET,
    { expiresIn: '1h' }
  )
  return {
    Cookie: `${SESSION_COOKIE}=${token}; ${CSRF_COOKIE}=${csrf}`,
    [CSRF_HEADER]: csrf,
  }
}

describe('Per-account cross-device theme endpoints (/api/auth/theme & /api/auth/me)', () => {
  let app: express.Express

  beforeEach(() => {
    const { prismaMock } = createThemePrismaMock()
    app = express()
    app.use(express.json())
    app.use(cookieParser())
    app.use(csrfProtection)
    app.use('/api/auth', authRouter(prismaMock, JWT_SECRET, 'http://localhost:5173'))
  })

  it('persists theme per account across devices (Mobile -> Desktop) and isolates Student, Teacher, and Admin', async () => {
    const studentAuth = makeAuthHeaders('sess-student', 'user-student-1', 'student')
    const teacherAuth = makeAuthHeaders('sess-teacher', 'user-teacher-1', 'teacher')
    const adminAuth = makeAuthHeaders('sess-admin', 'user-admin-1', 'school_admin')

    // 1. Mobile switches Student account to dark
    const stuPut = await request(app)
      .put('/api/auth/theme')
      .set(studentAuth)
      .send({ theme: 'dark', updatedAt: 1700000010000 })
    expect(stuPut.status).toBe(200)
    expect(stuPut.body.theme).toBe('dark')

    // 2. Teacher switches Teacher account to light; Admin leaves unset
    const tchPut = await request(app)
      .put('/api/auth/theme')
      .set(teacherAuth)
      .send({ theme: 'light', updatedAt: 1700000015000 })
    expect(tchPut.status).toBe(200)
    expect(tchPut.body.theme).toBe('light')

    // 3. Desktop opens the SAME Student account -> receives dark via /me and /theme
    const stuMe = await request(app).get('/api/auth/me').set(studentAuth)
    expect(stuMe.status).toBe(200)
    expect(stuMe.body.user.theme).toBe('dark')
    expect(stuMe.body.user.themeUpdatedAt).toBe(1700000010000)

    const stuGet = await request(app).get('/api/auth/theme').set(studentAuth)
    expect(stuGet.status).toBe(200)
    expect(stuGet.body).toEqual({ theme: 'dark', updatedAt: 1700000010000 })

    // 4. Teacher and Admin remain strictly separate
    const tchGet = await request(app).get('/api/auth/theme').set(teacherAuth)
    expect(tchGet.body).toEqual({ theme: 'light', updatedAt: 1700000015000 })

    const admGet = await request(app).get('/api/auth/theme').set(adminAuth)
    expect(admGet.body).toEqual({ theme: null, updatedAt: 0 })
  })

  it('prevents older device timestamps from overwriting newer theme choice and rejects invalid values', async () => {
    const studentAuth = makeAuthHeaders('sess-student', 'user-student-1', 'student')

    await request(app)
      .put('/api/auth/theme')
      .set(studentAuth)
      .send({ theme: 'dark', updatedAt: 1700000050000 })

    // Stale desktop request with older timestamp does not overwrite dark -> light
    const stalePut = await request(app)
      .put('/api/auth/theme')
      .set(studentAuth)
      .send({ theme: 'light', updatedAt: 1700000010000 })
    expect(stalePut.status).toBe(200)
    expect(stalePut.body.theme).toBe('dark')
    expect(stalePut.body.updatedAt).toBe(1700000050000)

    const badPut = await request(app)
      .put('/api/auth/theme')
      .set(studentAuth)
      .send({ theme: 'midnight-purple' })
    expect(badPut.status).toBe(400)
  })
})
