// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest'
import { proxyToApi } from './proxy'

describe('Cloudflare Pages API proxy', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns 503 when API_ORIGIN is missing or invalid', async () => {
    const resMissing = await proxyToApi({
      request: new Request('https://edutech.pages.dev/api/health'),
      env: {},
    })
    expect(resMissing.status).toBe(503)

    const resInvalid = await proxyToApi({
      request: new Request('https://edutech.pages.dev/api/health'),
      env: { API_ORIGIN: 'not-a-url' },
    })
    expect(resInvalid.status).toBe(503)
  })

  it('forwards headers, client IP, and preserves multi-value Set-Cookie while stripping content-encoding', async () => {
    const upstreamHeaders = new Headers({
      'content-type': 'application/json',
      'content-encoding': 'gzip',
      'content-length': '123',
    })
    upstreamHeaders.append('set-cookie', 'edutech_sid=abc; Path=/; HttpOnly; Secure')
    upstreamHeaders.append('set-cookie', 'edutech_csrf=xyz; Path=/; Secure')

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: upstreamHeaders,
      })
    )
    vi.stubGlobal('fetch', fetchMock)

    const res = await proxyToApi({
      request: new Request('https://edutech.pages.dev/api/auth/login?mode=school', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-connecting-ip': '203.0.113.50',
          origin: 'https://edutech.pages.dev',
        },
        body: JSON.stringify({ email: 'admin@school.local' }),
      }),
      env: { API_ORIGIN: 'https://api.example.com/' },
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [targetUrl, init] = fetchMock.mock.calls[0]
    expect(targetUrl).toBe('https://api.example.com/api/auth/login?mode=school')
    const sentHeaders = init.headers as Headers
    expect(sentHeaders.get('host')).toBe('api.example.com')
    expect(sentHeaders.get('x-forwarded-host')).toBe('edutech.pages.dev')
    expect(sentHeaders.get('x-forwarded-proto')).toBe('https')
    expect(sentHeaders.get('x-real-ip')).toBe('203.0.113.50')

    expect(res.status).toBe(200)
    expect(res.headers.get('content-encoding')).toBeNull()
    expect(res.headers.get('content-length')).toBeNull()
    expect(res.headers.getSetCookie()).toEqual([
      'edutech_sid=abc; Path=/; HttpOnly; Secure',
      'edutech_csrf=xyz; Path=/; Secure',
    ])
    expect(await res.json()).toEqual({ ok: true })
  })

  it('returns 502 when upstream fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network error')))

    const res = await proxyToApi({
      request: new Request('https://edutech.pages.dev/health'),
      env: { API_ORIGIN: 'https://api.example.com' },
    })
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'Upstream API unavailable' })
  })
})
