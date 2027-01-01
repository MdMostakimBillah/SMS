import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Router, handleAppRequest } from '../webRouter'
import { blockAutomatedBots, verifyTurnstileIfConfigured } from './botProtection'

describe('botProtection middleware', () => {
  beforeEach(() => {
    delete process.env.TURNSTILE_SECRET_KEY
  })

  it('blocks known vulnerability scanner User-Agents', async () => {
    const app = Router()
    app.post('/test', blockAutomatedBots(), (_req, res) => res.json({ ok: true }))

    const res = await handleAppRequest(
      new Request('http://localhost/test', {
        method: 'POST',
        headers: { 'user-agent': 'sqlmap/1.7' },
      }),
      app
    )
    expect(res.status).toBe(403)
  })

  it('allows normal browser User-Agents and passes through Turnstile when unconfigured', async () => {
    const app = Router()
    app.post('/test', blockAutomatedBots(), verifyTurnstileIfConfigured(), (_req, res) => res.json({ ok: true }))

    const res = await handleAppRequest(
      new Request('http://localhost/test', {
        method: 'POST',
        headers: { 'user-agent': 'Mozilla/5.0' },
      }),
      app
    )
    expect(res.status).toBe(200)
  })
})
