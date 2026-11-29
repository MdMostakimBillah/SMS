import { describe, it, expect } from 'vitest'
import express from 'express'
import cookieParser from 'cookie-parser'
import request from 'supertest'
import type { PrismaClient } from '@prisma/client'
import { authRouter } from './auth.js'
import { csrfProtection } from '../middleware/csrf.js'
import { SESSION_COOKIE } from '../middleware/auth.js'
import { sealLoginPath } from '../lib/loginPathCrypto.js'

const JWT_SECRET = 'test-auth-verify-login-path-secret-32c'

describe('POST /api/auth/verify-login-path', () => {
  it('verifies sealed DB login path even when a stale session cookie lacks a CSRF header', async () => {
    const sealed = sealLoginPath('custom-db-secret17', JWT_SECRET)
    const prismaMock = {
      systemConfig: {
        findUnique: async ({ where }: any) =>
          where?.key === 'super_admin_login_path' ? { key: 'super_admin_login_path', value: sealed } : null,
      },
    } as unknown as PrismaClient

    const app = express()
    app.use(express.json())
    app.use(cookieParser())
    app.use('/api', csrfProtection)
    app.use('/api/auth', authRouter(prismaMock, JWT_SECRET, 'http://localhost:5173', null))

    // Stale HttpOnly session cookie without x-csrf-token must NOT lock out login path verification
    const validRes = await request(app)
      .post('/api/auth/verify-login-path')
      .set('Cookie', `${SESSION_COOKIE}=stale-expired-token`)
      .send({ path: 'custom-db-secret17' })

    expect(validRes.status).toBe(200)
    expect(validRes.body).toEqual({ valid: true })

    const invalidRes = await request(app)
      .post('/api/auth/verify-login-path')
      .set('Cookie', `${SESSION_COOKIE}=stale-expired-token`)
      .send({ path: 'wrong-stale-path-999' })

    expect(invalidRes.status).toBe(200)
    expect(invalidRes.body).toEqual({ valid: false })
  })
})
