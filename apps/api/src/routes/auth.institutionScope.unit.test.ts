import { describe, it, expect, beforeAll } from 'vitest'
import express from 'express'
import cookieParser from 'cookie-parser'
import request from 'supertest'
import { hash } from '@node-rs/argon2'
import type { PrismaClient } from '@prisma/client'
import { authRouter } from './auth.js'
import { doesUserBelongToInstitution } from '../lib/resolveSchool.js'

const JWT_SECRET = 'test-auth-institution-scope-secret-32c'
const PASSWORD = 'StrongPassword123!'

describe('doesUserBelongToInstitution & POST /api/auth/login institution isolation', () => {
  let pwHash = ''
  let sessionsCreated = 0

  beforeAll(async () => {
    pwHash = await hash(PASSWORD, { algorithm: 2, memoryCost: 65536, timeCost: 3, parallelism: 1 })
  })

  function buildApp() {
    sessionsCreated = 0
    const mscSchool = {
      id: 'school-msc-uuid',
      name: 'MSC College',
      domain: 'msc',
      status: 'active',
      expiresAt: null,
      storageMode: 'cloud',
    }
    const otherSchool = {
      id: 'school-other-uuid',
      name: 'Other School',
      domain: 'other',
      status: 'active',
      expiresAt: null,
      storageMode: 'cloud',
    }

    const users: Record<string, any> = {
      'admin@msc.edu': {
        id: 'u-msc',
        email: 'admin@msc.edu',
        passwordHash: pwHash,
        name: 'MSC Admin',
        role: 'school_admin',
        schoolId: mscSchool.id,
        school: mscSchool,
        avatar: null,
        isActive: true,
      },
      'admin@other.edu': {
        id: 'u-other',
        email: 'admin@other.edu',
        passwordHash: pwHash,
        name: 'Other Admin',
        role: 'school_admin',
        schoolId: otherSchool.id,
        school: otherSchool,
        avatar: null,
        isActive: true,
      },
      'super@edutech.bd': {
        id: 'u-super',
        email: 'super@edutech.bd',
        passwordHash: pwHash,
        name: 'Super Admin',
        role: 'super_admin',
        schoolId: null,
        school: null,
        avatar: null,
        isActive: true,
      },
    }

    const prismaMock = {
      user: {
        findUnique: async ({ where }: any) => users[where?.email] ?? null,
        findFirst: async () => null,
        update: async () => null,
      },
      teacher: {
        findFirst: async () => null,
      },
      school: {
        findFirst: async () => null,
      },
      session: {
        create: async ({ data }: any) => {
          sessionsCreated += 1
          return { id: data?.id || 'sess-1', userId: data?.userId, createdAt: new Date(), expiresAt: data?.expiresAt }
        },
      },
      mediaObject: {
        aggregate: async () => ({ _sum: { sizeBytes: 0 }, _count: { id: 0 } }),
      },
    } as unknown as PrismaClient

    const app = express()
    app.use(express.json())
    app.use(cookieParser())
    app.use('/api/auth', authRouter(prismaMock, JWT_SECRET, 'https://localhost:5173', null))
    return app
  }

  it('helper enforces case-insensitive school match and blocks super_admin / foreign users', () => {
    const mscUser = { role: 'teacher', schoolId: 'school-msc-uuid', school: { id: 'school-msc-uuid', domain: 'msc' } }
    const superUser = { role: 'super_admin', schoolId: null, school: null }

    expect(doesUserBelongToInstitution(mscUser, 'msc')).toBe(true)
    expect(doesUserBelongToInstitution(mscUser, 'MSC')).toBe(true)
    expect(doesUserBelongToInstitution(mscUser, 'school-msc-uuid')).toBe(true)
    expect(doesUserBelongToInstitution(mscUser, 'other')).toBe(false)
    expect(doesUserBelongToInstitution(superUser, 'msc')).toBe(false)
    expect(doesUserBelongToInstitution(superUser, undefined)).toBe(true)
  })

  it('rejects foreign school credentials on /i/msc with 401 and creates no session', async () => {
    const app = buildApp()
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://localhost:5173')
      .send({ email: 'admin@other.edu', password: PASSWORD, institution: 'msc' })

    expect(res.status).toBe(401)
    expect(res.body.error).toBe('Invalid credentials')
    expect(sessionsCreated).toBe(0)
    expect(res.headers['set-cookie']).toBeUndefined()
  })

  it('rejects super_admin login attempts on /i/msc without triggering verification challenge', async () => {
    const app = buildApp()
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://localhost:5173')
      .send({ email: 'super@edutech.bd', password: PASSWORD, institution: 'msc' })

    expect(res.status).toBe(401)
    expect(res.body.error).toBe('Invalid credentials')
    expect(res.body.requiresVerification).toBeUndefined()
    expect(sessionsCreated).toBe(0)
  })

  it('allows matching msc institution user (case-insensitive) and platform super_admin without institution', async () => {
    const app = buildApp()

    const okRes = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://localhost:5173')
      .send({ email: 'admin@msc.edu', password: PASSWORD, institution: 'MSC' })
    expect(okRes.status).toBe(200)
    expect(okRes.body.user?.email).toBe('admin@msc.edu')
    expect(sessionsCreated).toBe(1)

    const superRes = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://localhost:5173')
      .send({ email: 'super@edutech.bd', password: PASSWORD })
    expect(superRes.status).toBe(200)
    expect(superRes.body.requiresVerification).toBe(true)
  })
})
