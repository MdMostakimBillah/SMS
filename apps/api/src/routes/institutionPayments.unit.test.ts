import { describe, it, expect, beforeEach } from 'vitest'
import express from 'express'
import cookieParser from 'cookie-parser'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import type { PrismaClient } from '@prisma/client'
import { institutionPaymentsRouter } from './institutionPayments.js'
import { SESSION_COOKIE, CSRF_COOKIE, CSRF_HEADER } from '../middleware/auth.js'
import { csrfProtection } from '../middleware/csrf.js'

const JWT_SECRET = 'test-payment-jwt-secret-at-least-32-chars-0001'

function createInMemoryPaymentPrisma() {
  const sessions = new Map<string, any>()
  const systemConfig = new Map<string, { key: string; value: string }>()
  const schools = new Map<string, any>()

  sessions.set('sess-super', {
    id: 'sess-super',
    userId: 'user-super',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 3600_000),
    user: { id: 'user-super', role: 'super_admin', schoolId: null, isActive: true },
  })
  sessions.set('sess-school-1', {
    id: 'sess-school-1',
    userId: 'user-school-1',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 3600_000),
    user: { id: 'user-school-1', role: 'school_admin', schoolId: 'school-1', isActive: true },
  })
  sessions.set('sess-school-2', {
    id: 'sess-school-2',
    userId: 'user-school-2',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 3600_000),
    user: { id: 'user-school-2', role: 'school_admin', schoolId: 'school-2', isActive: true },
  })

  schools.set('school-1', {
    id: 'school-1',
    name: 'Sunrise Academy',
    domain: 'sunrise',
    eiin: '100101',
    status: 'active',
    plan: 'basic',
    paymentStatus: 'trial',
    expiresAt: new Date(Date.now() + 5 * 86400_000),
    notificationsData: '[]',
  })
  schools.set('school-2', {
    id: 'school-2',
    name: 'Delta High School',
    domain: 'delta',
    eiin: '100202',
    status: 'active',
    plan: 'basic',
    paymentStatus: 'trial',
    expiresAt: new Date(Date.now() + 5 * 86400_000),
    notificationsData: '[]',
  })

  const prismaMock: any = {
    session: {
      findUnique: async ({ where }: any) => sessions.get(where.id) ?? null,
    },
    systemConfig: {
      findUnique: async ({ where }: any) => systemConfig.get(where.key) ?? null,
      upsert: async ({ where, update, create }: any) => {
        const prev = systemConfig.get(where.key)
        const next = prev ? { ...prev, ...update } : { ...create }
        systemConfig.set(where.key, next)
        return next
      },
    },
    school: {
      findUnique: async ({ where }: any) => schools.get(where.id) ?? null,
      findFirst: async ({ where }: any) => {
        const ors = where?.OR || []
        for (const s of schools.values()) {
          for (const cond of ors) {
            if (
              (cond.id && s.id === cond.id) ||
              (cond.domain && s.domain === cond.domain) ||
              (cond.eiin && s.eiin === cond.eiin)
            ) {
              return { ...s }
            }
          }
        }
        return null
      },
      update: async ({ where, data }: any) => {
        const s = schools.get(where.id)
        if (!s) throw new Error('School not found')
        Object.assign(s, data)
        return { ...s }
      },
    },
  }

  return { prisma: prismaMock as PrismaClient, schools }
}

function makeAuthCookies(userId: string, jti: string, role: string, schoolId: string | null) {
  const token = jwt.sign({ userId, jti, role, schoolId }, JWT_SECRET, { expiresIn: '1h' })
  const csrf = 'csrf-token-value-123'
  return {
    cookie: `${SESSION_COOKIE}=${token}; ${CSRF_COOKIE}=${csrf}`,
    csrf,
  }
}

describe('institutionPaymentsRouter tenant isolation and super_admin approval', () => {
  let prisma: PrismaClient
  let schools: Map<string, any>
  let app: express.Express

  beforeEach(() => {
    const mem = createInMemoryPaymentPrisma()
    prisma = mem.prisma
    schools = mem.schools
    app = express()
    app.use(express.json())
    app.use(cookieParser())
    app.use('/api', csrfProtection)
    app.use('/api/institution-payments', institutionPaymentsRouter(prisma, JWT_SECRET))
  })

  it('rejects cross-tenant payment spoofing and binds submission to authenticated institution', async () => {
    const school1Auth = makeAuthCookies('user-school-1', 'sess-school-1', 'school_admin', 'school-1')
    const school2Auth = makeAuthCookies('user-school-2', 'sess-school-2', 'school_admin', 'school-2')
    const superAuth = makeAuthCookies('user-super', 'sess-super', 'super_admin', null)

    // School 1 cannot submit a payment targeting School 2
    const spoofRes = await request(app)
      .post('/api/institution-payments')
      .set('Cookie', school1Auth.cookie)
      .set(CSRF_HEADER, school1Auth.csrf)
      .send({
        schoolId: 'school-2',
        schoolSlug: 'delta',
        eiin: '100202',
        packageName: 'Standard',
        amount: 2200,
        months: 1,
        senderNumber: '01711111111',
        trxId: 'SPOOF9991',
      })
    expect(spoofRes.status).toBe(403)

    // School 1 valid payment binds authoritative School 1 identity even if slug/eiin differ
    const validRes = await request(app)
      .post('/api/institution-payments')
      .set('Cookie', school1Auth.cookie)
      .set(CSRF_HEADER, school1Auth.csrf)
      .send({
        schoolId: 'inst-current',
        schoolSlug: 'delta',
        eiin: '100202',
        packageName: 'Standard',
        amount: 2200,
        months: 2,
        senderNumber: '01711111111',
        trxId: 'SUNRISE1234',
      })
    expect(validRes.status).toBe(201)
    expect(validRes.body.payment.schoolId).toBe('school-1')
    expect(validRes.body.payment.schoolSlug).toBe('sunrise')
    expect(validRes.body.payment.eiin).toBe('100101')

    // School 2 cannot see School 1 payment
    const listSchool2 = await request(app)
      .get('/api/institution-payments')
      .set('Cookie', school2Auth.cookie)
    expect(listSchool2.status).toBe(200)
    expect(listSchool2.body.payments).toHaveLength(0)

    // Non-super-admin cannot approve or update gateway config
    const forbidApprove = await request(app)
      .post(`/api/institution-payments/${validRes.body.payment.id}/approve`)
      .set('Cookie', school1Auth.cookie)
      .set(CSRF_HEADER, school1Auth.csrf)
      .send({})
    expect(forbidApprove.status).toBe(403)

    const forbidCfg = await request(app)
      .put('/api/institution-payments/config')
      .set('Cookie', school1Auth.cookie)
      .set(CSRF_HEADER, school1Auth.csrf)
      .send({ bkash: { number: '01900000000' } })
    expect(forbidCfg.status).toBe(403)

    // Super admin sees all and approves School 1 payment, extending expiry and upgrading plan
    const beforeExpiry = new Date(schools.get('school-1').expiresAt).getTime()
    const approveRes = await request(app)
      .post(`/api/institution-payments/${validRes.body.payment.id}/approve`)
      .set('Cookie', superAuth.cookie)
      .set(CSRF_HEADER, superAuth.csrf)
      .send({ packageName: 'Premium', months: 3 })
    expect(approveRes.status).toBe(200)
    expect(approveRes.body.payment.status).toBe('approved')

    const updatedSchool1 = schools.get('school-1')
    expect(updatedSchool1.plan).toBe('premium')
    expect(updatedSchool1.paymentStatus).toBe('paid')
    expect(updatedSchool1.status).toBe('active')
    expect(new Date(updatedSchool1.expiresAt).getTime()).toBeGreaterThan(beforeExpiry)
  })
})
