// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  bridgeExpressRequest,
  MAX_BRIDGE_BODY_BYTES,
  resolveTrustedClientIp,
} from './expressBridge'

describe('expressBridge security and response fidelity', () => {
  it('prefers platform-verified IP headers over spoofed x-forwarded-for', () => {
    const h = new Headers({
      'x-forwarded-for': '9.9.9.9, 10.0.0.1',
      'x-real-ip': '203.0.113.5',
      'x-vercel-forwarded-for': '198.51.100.42',
    })
    expect(resolveTrustedClientIp(h)).toBe('198.51.100.42')

    const h2 = new Headers({ 'x-forwarded-for': '9.9.9.9', 'cf-connecting-ip': '203.0.113.8' })
    expect(resolveTrustedClientIp(h2)).toBe('203.0.113.8')
  })

  it('rejects oversized payloads (>52MB) with 413 before invoking Express', async () => {
    const handler = vi.fn()
    const req = new Request('https://edutech.local/api/storage-requests', {
      method: 'POST',
      headers: { 'content-length': String(MAX_BRIDGE_BODY_BYTES + 1) },
      body: 'small',
    })

    const res = await bridgeExpressRequest(req, handler)
    expect(res.status).toBe(413)
    expect(handler).not.toHaveBeenCalled()
    expect(await res.json()).toEqual({ error: 'Request payload too large' })
  })

  it('preserves multi-value Set-Cookie headers, JSON payloads, and empty 204 responses', async () => {
    const app = (req: IncomingMessage, res: ServerResponse) => {
      if (req.url === '/api/empty') {
        res.statusCode = 204
        res.end('should-be-stripped')
        return
      }
      res.statusCode = 200
      res.setHeader('content-type', 'application/json')
      res.setHeader('set-cookie', ['a=1; Path=/; HttpOnly', 'b=2; Path=/'])
      res.end(JSON.stringify({ ok: true, ip: req.socket.remoteAddress }))
    }

    const res200 = await bridgeExpressRequest(
      new Request('https://edutech.local/api/ping', {
        headers: { 'x-real-ip': '203.0.113.10' },
      }),
      app
    )
    expect(res200.status).toBe(200)
    expect(await res200.json()).toEqual({ ok: true, ip: '203.0.113.10' })
    expect(res200.headers.get('set-cookie')).toContain('a=1')

    const res204 = await bridgeExpressRequest(new Request('https://edutech.local/api/empty'), app)
    expect(res204.status).toBe(204)
    expect(await res204.text()).toBe('')
  })
})
