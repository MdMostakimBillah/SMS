// @vitest-environment node
import { describe, it, expect } from 'vitest'
import {
  Router,
  handleAppRequest,
  resolveClientIp,
  MAX_REQUEST_BODY_BYTES,
} from './webRouter'
import { hashPassword, verifyPassword } from './lib/password'
import { verifyArgon2PureJs } from './lib/argon2Fallback'
import { isNeonDatabaseUrl, createRequestDbScope, runWithRequestDb, prismaProxy } from './lib/dbContext'

describe('Next.js WebRouter and WASM Argon2id password compatibility', () => {
  it('routes params, query strings, JSON bodies, and cookies cleanly without Express', async () => {
    const app = Router()
    const sub = Router()

    sub.get('/items/:id', (req, res) => {
      res.cookie('edutech_sid', 'tok-1', { httpOnly: true, secure: false, sameSite: 'lax', maxAge: 60_000 })
      res.json({ id: req.params.id, filter: req.query.filter, cookie: req.cookies.test_c })
    })

    sub.post('/echo', (req, res) => {
      res.status(201).json({ received: req.body })
    })

    app.use('/api/test', sub)

    const getRes = await handleAppRequest(
      new Request('https://somonnoy.workers.dev/api/test/items/abc-123?filter=active', {
        headers: { cookie: 'test_c=hello%20world' },
      }),
      app
    )
    expect(getRes.status).toBe(200)
    expect(await getRes.json()).toEqual({ id: 'abc-123', filter: 'active', cookie: 'hello world' })
    expect(getRes.headers.get('set-cookie')).toContain('edutech_sid=tok-1')

    const postRes = await handleAppRequest(
      new Request('https://somonnoy.workers.dev/api/test/echo', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'SOMONNOY' }),
      }),
      app
    )
    expect(postRes.status).toBe(201)
    expect(await postRes.json()).toEqual({ received: { name: 'SOMONNOY' } })
  })

  it('rejects oversized bodies and malformed JSON safely', async () => {
    const app = Router()
    app.post('/api/test', (_req, res) => res.json({ ok: true }))

    const tooLarge = await handleAppRequest(
      new Request('https://somonnoy.workers.dev/api/test', {
        method: 'POST',
        headers: { 'content-length': String(MAX_REQUEST_BODY_BYTES + 1) },
        body: '{}',
      }),
      app
    )
    expect(tooLarge.status).toBe(413)

    const badJson = await handleAppRequest(
      new Request('https://somonnoy.workers.dev/api/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{bad',
      }),
      app
    )
    expect(badJson.status).toBe(400)
  })

  it('prefers Cloudflare cf-connecting-ip when resolving client IP', () => {
    const headers = new Headers({
      'cf-connecting-ip': '203.0.113.42',
      'x-forwarded-for': '198.51.100.1',
    })
    expect(resolveClientIp(headers)).toBe('203.0.113.42')
  })

  it('hashes and verifies passwords via WebCrypto PBKDF2 and verifies legacy Argon2id hashes', async () => {
    const hashed = await hashPassword('SuperSecure!123')
    expect(hashed.startsWith('$pbkdf2-sha256$')).toBe(true)
    expect(await verifyPassword(hashed, 'SuperSecure!123')).toBe(true)
    expect(await verifyPassword(hashed, 'WrongPassword')).toBe(false)

    // Precomputed $argon2id$ hash for "MySecretPassword123!" (from @node-rs/argon2 / hash-wasm)
    const legacyArgon2 = '$argon2id$v=19$m=65536,t=3,p=1$MTIzNDU2Nzg5MDEyMzQ1Ng$V0gExW/CnzS9D/1tbS6Cxhxg9MULu1dT1WdUWaCCQ40'
    expect(await verifyArgon2PureJs(legacyArgon2, 'MySecretPassword123!')).toBe(true)
    expect(await verifyArgon2PureJs(legacyArgon2, 'WrongPassword')).toBe(false)
    expect(await verifyPassword(legacyArgon2, 'MySecretPassword123!')).toBe(true)
  }, 30_000)

  it('detects Neon URLs and isolates per-request DB scopes cleanly', async () => {
    expect(isNeonDatabaseUrl('postgresql://user:pass@ep-cool-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require')).toBe(true)
    expect(isNeonDatabaseUrl('postgresql://edutech:changeme@localhost:5432/edutech')).toBe(false)

    const scopeA = createRequestDbScope('postgresql://user:pass@ep-a.aws.neon.tech/db')
    const scopeB = createRequestDbScope('postgresql://user:pass@ep-b.aws.neon.tech/db')

    let clientA1: unknown
    let clientA2: unknown
    let clientB1: unknown

    await runWithRequestDb(scopeA, async () => {
      clientA1 = prismaProxy.$queryRawUnsafe
      expect(scopeA.getPrisma()).toBe(scopeA.getPrisma())
      await runWithRequestDb(scopeB, async () => {
        clientB1 = scopeB.getPrisma()
        expect(clientB1).not.toBe(scopeA.getPrisma())
      })
      clientA2 = scopeA.getPrisma()
      expect(clientA2).toBe(scopeA.getPrisma())
      expect(typeof clientA1).toBe('function')
    })

    await Promise.all([scopeA.dispose(), scopeB.dispose()])
  })
})
