import { describe, it, expect, beforeEach } from 'vitest'
import express from 'express'
import cookieParser from 'cookie-parser'
import jwt from 'jsonwebtoken'
import request from 'supertest'
import type { PrismaClient } from '@prisma/client'
import { schoolRouter } from './schools.js'
import { SESSION_COOKIE, CSRF_COOKIE, CSRF_HEADER } from '../middleware/auth.js'
import { csrfProtection } from '../middleware/csrf.js'

const JWT_SECRET = 'test-schools-permissions-jwt-secret-32chars'

function createPermissionsPrismaMock() {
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

  const prismaMock = {
    session: {
      findUnique: async ({ where }: any) => sessions.get(where.id) || null,
    },
    school: {
      findFirst: async ({ where }: any) => {
        const ors = where?.OR || []
        for (const s of schools.values()) {
          for (const cond of ors) {
            if (cond.id && s.id === cond.id) return s
            if (cond.domain && s.domain === cond.domain) return s
          }
        }
        return null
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

  return { prismaMock, systemConfig }
}

function makeCookieHeader(sessId: string, csrf = 'csrf-perm-1') {
  const metaMap: Record<string, { userId: string; role: string; schoolId: string | null }> = {
    'sess-admin': { userId: 'user-admin-1', role: 'school_admin', schoolId: 'school-1' },
    'sess-teacher': { userId: 'user-teacher-1', role: 'teacher', schoolId: 'school-1' },
    'sess-other': { userId: 'user-admin-2', role: 'school_admin', schoolId: 'school-2' },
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

describe('Institution Permissions Database Endpoints', () => {
  let app: express.Express
  let state: ReturnType<typeof createPermissionsPrismaMock>

  beforeEach(() => {
    state = createPermissionsPrismaMock()
    app = express()
    app.use(express.json())
    app.use(cookieParser())
    app.use('/api', csrfProtection)
    app.use('/api/schools', schoolRouter(state.prismaMock, JWT_SECRET, null))
  })

  it('persists roles & staffPermissions across sessions, strips defaultPassword, and lets teachers read their school assignments', async () => {
    const adminAuth = makeCookieHeader('sess-admin')
    const teacherAuth = makeCookieHeader('sess-teacher')

    const putRes = await request(app)
      .put('/api/schools/demo-academy/permissions')
      .set('Cookie', adminAuth.cookie)
      .set(CSRF_HEADER, adminAuth.csrf)
      .send({
        roles: [{ id: 'role-class_teacher', name: 'Class Teacher', dataScope: 'own_class', permissions: [] }],
        staffPermissions: [
          {
            id: 'SP-1',
            staffId: 'TCH-001',
            staffName: 'Nusrat Jahan',
            staffNameBn: 'নুসরাত জাহান',
            roleId: 'role-class_teacher',
            email: 'nusrat@school.bd',
            defaultPassword: 'Secret-Password-Should-Strip',
            overrides: [],
          },
        ],
        updatedAt: 1700000010000,
      })

    expect(putRes.status).toBe(200)
    expect(putRes.body.staffPermissions).toHaveLength(1)
    expect(putRes.body.staffPermissions[0].defaultPassword).toBeUndefined()

    const teacherGet = await request(app)
      .get('/api/schools/demo-academy/permissions')
      .set('Cookie', teacherAuth.cookie)

    expect(teacherGet.status).toBe(200)
    expect(teacherGet.body.roles).toHaveLength(1)
    expect(teacherGet.body.staffPermissions[0].staffId).toBe('TCH-001')
    expect(teacherGet.body.staffPermissions[0].roleId).toBe('role-class_teacher')
    expect(teacherGet.body.staffPermissions[0].defaultPassword).toBeUndefined()
  })

  it('forbids teachers from writing permissions and blocks cross-tenant access', async () => {
    const teacherAuth = makeCookieHeader('sess-teacher')
    const otherAuth = makeCookieHeader('sess-other')

    const teacherPut = await request(app)
      .put('/api/schools/demo-academy/permissions')
      .set('Cookie', teacherAuth.cookie)
      .set(CSRF_HEADER, teacherAuth.csrf)
      .send({ roles: [], staffPermissions: [] })
    expect(teacherPut.status).toBe(403)

    const otherGet = await request(app)
      .get('/api/schools/demo-academy/permissions')
      .set('Cookie', otherAuth.cookie)
    expect(otherGet.status).toBe(403)
  })
})
