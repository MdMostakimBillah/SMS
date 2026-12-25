// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Readable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'

type MockApp = (req: IncomingMessage, res: ServerResponse) => void

let activeMockApp: MockApp = (_req, res) => {
  res.statusCode = 200
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify({ ok: true }))
}

vi.mock('node:url', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:url')>()
  return {
    ...actual,
    pathToFileURL: () => new URL('mock://edutech-api-runtime'),
  }
})

describe('expressBridge handleExpressRequest', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('bridges GET, POST JSON body, multi-value Set-Cookie headers, and binary streams', async () => {
    const originalFunction = globalThis.Function
    const mockRuntime = {
      getApiApp: async () => (req: IncomingMessage, res: ServerResponse) => activeMockApp(req, res),
    }

    vi.stubGlobal(
      'Function',
      class FakeFunction {
        constructor() {
          return () => Promise.resolve(mockRuntime)
        }
      } as unknown as FunctionConstructor
    )

    try {
      const { handleExpressRequest } = await import('./expressBridge')

      // 1. POST JSON + multi-value Set-Cookie
      activeMockApp = (req, res) => {
        const chunks: Buffer[] = []
        req.on('data', (c: Buffer) => chunks.push(c))
        req.on('end', () => {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          res.statusCode = 201
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('Set-Cookie', ['a=1; Path=/', 'b=2; Path=/'])
          res.end(JSON.stringify({ method: req.method, url: req.url, received: parsed }))
        })
      }

      const postRes = await handleExpressRequest(
        new Request('http://localhost:3000/api/test?foo=bar', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ hello: 'next' }),
        })
      )
      expect(postRes.status).toBe(201)
      expect(await postRes.json()).toEqual({
        method: 'POST',
        url: '/api/test?foo=bar',
        received: { hello: 'next' },
      })
      expect(postRes.headers.getSetCookie()).toEqual(['a=1; Path=/', 'b=2; Path=/'])

      // 2. Binary stream.pipe(res) (mirrors /api/media/:id)
      activeMockApp = (_req, res) => {
        res.statusCode = 200
        res.setHeader('Content-Type', 'image/webp')
        const stream = Readable.from([Buffer.from('RIFF'), Buffer.from('WEBP')])
        stream.pipe(res)
      }

      const streamRes = await handleExpressRequest(new Request('http://localhost:3000/api/media/public/1'))
      expect(streamRes.status).toBe(200)
      expect(streamRes.headers.get('content-type')).toBe('image/webp')
      const bytes = Buffer.from(await streamRes.arrayBuffer())
      expect(bytes.toString('utf8')).toBe('RIFFWEBP')
    } finally {
      vi.stubGlobal('Function', originalFunction)
    }
  })
})
