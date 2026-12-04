import { describe, expect, it, vi, afterEach } from 'vitest'
import { MAX_IMAGE_BYTES, MAX_IMAGE_SIZE_KB } from './constants'
import {
  compressImageFileToWebP,
  compressImageWithinLimit,
  dataUrlBytes,
  imageTooLarge,
  imageTooLargeMessage,
  validateImageSize,
} from './imageUpload'

const imageOfBytes = (bytes: number, type = 'image/jpeg', name = 'photo.jpg') =>
  new File([new ArrayBuffer(bytes)], name, { type })

afterEach(() => {
  vi.restoreAllMocks()
})

describe('imageUpload', () => {
  it('caps every image at 60KB', () => {
    expect(MAX_IMAGE_SIZE_KB).toBe(60)
    expect(MAX_IMAGE_BYTES).toBe(60 * 1024)
  })

  it('accepts an image at exactly the 60KB limit', () => {
    expect(imageTooLarge(imageOfBytes(MAX_IMAGE_BYTES))).toBe(false)
  })

  it('rejects an image one byte over the 60KB limit', () => {
    expect(imageTooLarge(imageOfBytes(MAX_IMAGE_BYTES + 1))).toBe(true)
  })

  it('returns the message only for oversized images', () => {
    expect(validateImageSize(imageOfBytes(MAX_IMAGE_BYTES), false)).toBeNull()
    expect(validateImageSize(imageOfBytes(MAX_IMAGE_BYTES + 1), false)).toBe(
      'Image must be under 60KB'
    )
  })

  it('phrases the message in Bangla when asked', () => {
    expect(imageTooLargeMessage(true)).toBe('ছবির সাইজ সর্বোচ্চ 60 KB')
  })
})

describe('dataUrlBytes', () => {
  it('measures the decoded payload, not the base64 text', () => {
    expect(dataUrlBytes('data:image/png;base64,AAAA')).toBe(3)
    expect(dataUrlBytes('data:image/png;base64,AAA=')).toBe(2)
    expect(dataUrlBytes('data:image/png;base64,AA==')).toBe(1)
  })

  it('treats a string with no payload as empty', () => {
    expect(dataUrlBytes('data:image/png;base64,')).toBe(0)
    expect(dataUrlBytes('not-a-data-url')).toBe(0)
  })
})

describe('compressImageWithinLimit', () => {
  it('keeps a WebP image that already fits under 60KB as-is', async () => {
    const file = new File(['small-webp'], 'photo.webp', { type: 'image/webp' })
    const result = await compressImageWithinLimit(file)

    expect(result).toMatchObject({ ok: true, bytes: file.size })
    expect(result.ok && result.dataUrl.startsWith('data:image/webp;base64,')).toBe(true)
  })

  it('converts non-WebP uploads (JPEG/PNG) into WebP under 60KB', async () => {
    const origCreateObjectURL = URL.createObjectURL
    const origRevokeObjectURL = URL.revokeObjectURL
    URL.createObjectURL = vi.fn(() => 'blob:mock')
    URL.revokeObjectURL = vi.fn()

    class MockImage {
      naturalWidth = 1600
      naturalHeight = 1200
      width = 1600
      height = 1200
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(_v: string) {
        setTimeout(() => this.onload?.(), 0)
      }
    }
    vi.stubGlobal('Image', MockImage)

    const smallWebpPayload = btoa('x'.repeat(30 * 1024)) // 30KB decoded (< 60KB)
    const oversizedWebpPayload = btoa('x'.repeat(90 * 1024)) // 90KB decoded (> 60KB)

    const origCreateElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => ({ drawImage: vi.fn() }),
          toDataURL: (type: string, quality: number) => {
            expect(type).toBe('image/webp')
            const payload = quality > 0.75 ? oversizedWebpPayload : smallWebpPayload
            return `data:image/webp;base64,${payload}`
          },
        } as unknown as HTMLCanvasElement
      }
      return origCreateElement(tag)
    })

    const pngFile = imageOfBytes(120 * 1024, 'image/png', 'logo.png')
    const result = await compressImageWithinLimit(pngFile, { maxDim: 512 })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.dataUrl.startsWith('data:image/webp;base64,')).toBe(true)
      expect(result.bytes).toBeLessThanOrEqual(MAX_IMAGE_BYTES)
    }

    const fileResult = await compressImageFileToWebP(pngFile, { maxDim: 512 })
    expect(fileResult.ok).toBe(true)
    if (fileResult.ok) {
      expect(fileResult.file.type).toBe('image/webp')
      expect(fileResult.file.name).toBe('logo.webp')
      expect(fileResult.file.size).toBeLessThanOrEqual(MAX_IMAGE_BYTES)
    }

    URL.createObjectURL = origCreateObjectURL
    URL.revokeObjectURL = origRevokeObjectURL
    vi.unstubAllGlobals()
  })
})
