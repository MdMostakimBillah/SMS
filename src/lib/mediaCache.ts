const MEDIA_CACHE_PREFIX = 'edutech_media_cache_'

export type CachedMediaField = 'logo' | 'banner'

function cacheKey(slug: string): string {
  return `${MEDIA_CACHE_PREFIX}${slug.trim().toLowerCase()}`
}

function readCache(slug: string): Partial<Record<CachedMediaField, string>> {
  if (typeof localStorage === 'undefined' || !slug?.trim()) return {}
  try {
    const raw = localStorage.getItem(cacheKey(slug))
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeCache(slug: string, data: Partial<Record<CachedMediaField, string>>): void {
  if (typeof localStorage === 'undefined' || !slug?.trim()) return
  try {
    if (!data.logo && !data.banner) {
      localStorage.removeItem(cacheKey(slug))
    } else {
      localStorage.setItem(cacheKey(slug), JSON.stringify(data))
    }
  } catch {
    // Ignore storage quota errors cleanly
  }
}

/**
 * Stores a compressed data:image/* URL in localStorage as an offline/broken-link
 * fallback for an institution's logo or banner.
 */
export function cacheLocalMedia(
  slug: string | null | undefined,
  field: CachedMediaField,
  dataUrl: string | null | undefined
): void {
  if (!slug?.trim() || !dataUrl || !dataUrl.startsWith('data:image/')) return
  const current = readCache(slug)
  if (current[field] === dataUrl) return
  writeCache(slug, { ...current, [field]: dataUrl })
}

/** Removes a cached local media fallback when the user deletes their logo or banner. */
export function removeCachedLocalMedia(
  slug: string | null | undefined,
  field: CachedMediaField
): void {
  if (!slug?.trim()) return
  const current = readCache(slug)
  if (!(field in current)) return
  const next = { ...current }
  delete next[field]
  writeCache(slug, next)
}

/** Retrieves a cached data:image/* URL fallback for the given institution slug and field. */
export function getCachedLocalMedia(
  slug: string | null | undefined,
  field: CachedMediaField
): string {
  if (!slug?.trim()) return ''
  const current = readCache(slug)
  const val = current[field]
  return typeof val === 'string' && val.startsWith('data:image/') ? val : ''
}
