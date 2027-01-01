// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { Router, handleAppRequest } from '../webRouter'
import { mediaRouter } from './media'

describe('mediaRouter without R2 storage configured', () => {
  const jwtSecret = 'test-jwt-secret-key-minimum-32-chars-long'
  const prismaMock = {
    mediaObject: {
      findFirst: vi.fn(),
    },
  } as any

  it('redirects public logo/banner requests cleanly instead of returning 503', async () => {
    const app = Router()
    app.use('/api/media', mediaRouter(prismaMock, jwtSecret, null))

    const res = await handleAppRequest(
      new Request('http://localhost/api/media/public/36efbe06-f4d3-4619-a804-1392c2880bfc'),
      app
    )
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/favicon.svg')
    expect(res.headers.get('cache-control')).toBe('no-store')
  })
})
