// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest'
import worker from './worker'

describe('Cloudflare Worker entry (Workers + Static Assets)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('proxies /api/* and /health* to API_ORIGIN instead of ASSETS', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const assetsFetch = vi.fn()

    const res = await worker.fetch(new Request('https://somonnoy.workers.dev/api/ping'), {
      API_ORIGIN: 'https://api.example.com',
      ASSETS: { fetch: assetsFetch },
    })

    expect(res.status).toBe(200)
    expect(assetsFetch).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('delegates non-API routes to env.ASSETS.fetch', async () => {
    const assetsFetch = vi.fn().mockResolvedValue(new Response('<html></html>', { status: 200 }))

    const res = await worker.fetch(new Request('https://somonnoy.workers.dev/i/demo-school'), {
      API_ORIGIN: 'https://api.example.com',
      ASSETS: { fetch: assetsFetch },
    })

    expect(res.status).toBe(200)
    expect(assetsFetch).toHaveBeenCalledTimes(1)
  })
})
