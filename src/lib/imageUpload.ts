import { MAX_IMAGE_BYTES, MAX_IMAGE_SIZE_KB } from '@/lib/constants'

/**
 * True when an image exceeds the app-wide upload ceiling.
 */
export function imageTooLarge(file: File): boolean {
  return file.size > MAX_IMAGE_BYTES
}

/** Bilingual rejection message, matching the surrounding page copy. */
export function imageTooLargeMessage(isBn: boolean): string {
  return isBn
    ? `ছবির সাইজ সর্বোচ্চ ${MAX_IMAGE_SIZE_KB} KB`
    : `Image must be under ${MAX_IMAGE_SIZE_KB}KB`
}

/**
 * Returns the rejection message when the file is over the limit, otherwise
 * `null`.
 */
export function validateImageSize(file: File, isBn: boolean): string | null {
  return imageTooLarge(file) ? imageTooLargeMessage(isBn) : null
}

/** Quality steps walked through when encoding WebP until it fits the cap (high to low to retain 50-60KB sharpness). */
const WEBP_QUALITY_STEPS = [0.9, 0.82, 0.74, 0.65, 0.56, 0.48, 0.4, 0.32, 0.24]
/** Default max longest edge when caller does not specify one. */
const DEFAULT_MAX_DIM = 1280
/** Longest edge we will shrink to before giving up. */
const MIN_DIMENSION = 64

export type CompressResult =
  | { ok: true; dataUrl: string; bytes: number }
  | { ok: false; reason: 'too-large' | 'decode-failed' }

/** Decoded size of a base64 data URL, in bytes. */
export function dataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',')
  if (comma < 0) return 0
  const base64 = dataUrl.slice(comma + 1)
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
  return Math.floor((base64.length * 3) / 4) - padding
}

/**
 * Encode an existing canvas as WebP data URL within the byte ceiling (`<= 60KB`).
 */
export function canvasToWebPDataUrl(
  canvas: HTMLCanvasElement,
  maxBytes = MAX_IMAGE_BYTES
): string | null {
  const limit = Math.min(maxBytes, MAX_IMAGE_BYTES)
  let current = canvas
  for (let step = 0; step < 8; step++) {
    for (const quality of WEBP_QUALITY_STEPS) {
      const dataUrl = current.toDataURL('image/webp', quality)
      if (!dataUrl.startsWith('data:image/webp')) {
        return null
      }
      if (dataUrlBytes(dataUrl) <= limit) {
        return dataUrl
      }
    }
    const nextW = Math.max(MIN_DIMENSION, Math.round(current.width * 0.75))
    const nextH = Math.max(MIN_DIMENSION, Math.round(current.height * 0.75))
    if (nextW === current.width && nextH === current.height) break
    const resized = document.createElement('canvas')
    resized.width = nextW
    resized.height = nextH
    resized.getContext('2d')?.drawImage(current, 0, 0, nextW, nextH)
    current = resized
  }
  return null
}

/**
 * Convert and compress any uploaded image into WebP format within the 60KB cap
 * (targeting the highest WebP quality under 60KB, typically 50-60KB for rich images).
 *
 * Non-WebP inputs (JPEG, PNG, GIF, BMP, etc.) are always converted to WebP via canvas
 * regardless of original file size. Pre-encoded WebP files already under the cap and
 * without an oversized dimension constraint are kept as-is.
 */
export async function compressImageWithinLimit(
  file: File,
  opts: { maxDim?: number; maxBytes?: number } = {}
): Promise<CompressResult> {
  const limit = Math.min(opts.maxBytes ?? MAX_IMAGE_BYTES, MAX_IMAGE_BYTES)

  if (file.type === 'image/webp' && file.size <= limit) {
    return { ok: true, dataUrl: await readAsDataURL(file), bytes: file.size }
  }

  const image = await decodeImage(file)
  if (!image) return { ok: false, reason: 'decode-failed' }

  const naturalMax = Math.max(image.naturalWidth || 0, image.naturalHeight || 0)
  const startDim = opts.maxDim
    ? Math.min(opts.maxDim, naturalMax || opts.maxDim)
    : Math.min(DEFAULT_MAX_DIM, naturalMax || DEFAULT_MAX_DIM)

  for (const dim of shrinkSteps(startDim)) {
    const canvas = drawScaled(image, dim)
    for (const quality of WEBP_QUALITY_STEPS) {
      const dataUrl = canvas.toDataURL('image/webp', quality)
      if (!dataUrl.startsWith('data:image/webp')) {
        continue
      }
      const bytes = dataUrlBytes(dataUrl)
      if (bytes <= limit) return { ok: true, dataUrl, bytes }
    }
  }

  return { ok: false, reason: 'too-large' }
}

/**
 * Convert an image File attachment into a WebP File within the 60KB cap.
 */
export async function compressImageFileToWebP(
  file: File,
  opts: { maxDim?: number; maxBytes?: number } = {}
): Promise<{ ok: true; file: File } | { ok: false; reason: 'too-large' | 'decode-failed' }> {
  const result = await compressImageWithinLimit(file, opts)
  if (!result.ok) return result
  const blob = dataUrlToBlob(result.dataUrl)
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'image'
  const webpFile = new File([blob], `${baseName}.webp`, { type: 'image/webp' })
  return { ok: true, file: webpFile }
}

function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',')
  const mimeMatch = dataUrl.slice(0, comma).match(/data:([^;]+)/)
  const mime = mimeMatch?.[1] || 'image/webp'
  const binary = atob(dataUrl.slice(comma + 1))
  const len = binary.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Blob([bytes], { type: mime })
}

/** Longest edges to try, stepping down by 25% to a floor of MIN_DIMENSION. */
function shrinkSteps(start: number): number[] {
  const steps: number[] = []
  let dim = Math.max(MIN_DIMENSION, Math.round(start))
  while (steps.length < 12) {
    steps.push(dim)
    if (dim <= MIN_DIMENSION) break
    dim = Math.max(MIN_DIMENSION, Math.round(dim * 0.75))
  }
  return steps
}

function readAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('Could not read file'))
    reader.readAsDataURL(file)
  })
}

function decodeImage(file: File): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      resolve(null)
    }
    img.src = url
  })
}

function drawScaled(image: HTMLImageElement, maxDim: number): HTMLCanvasElement {
  const width = image.naturalWidth || image.width
  const height = image.naturalHeight || image.height
  const scale = Math.min(1, maxDim / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas
}
