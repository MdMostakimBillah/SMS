import { useEffect, useState, useCallback } from 'react'
import { resolveMediaUrl } from '@/lib/api'
import { getCachedLocalMedia, type CachedMediaField } from '@/lib/mediaCache'
import { getSlug } from '@/lib/storage'

/**
 * Resolves an institution media URL (logo or banner) with automatic fallback
 * to the locally cached data URL when offline or when a remote URL fails to load,
 * plus image-load state for skeleton shimmer display.
 */
export function useMediaSrc(
  src: string | null | undefined,
  field: CachedMediaField,
  explicitSlug?: string | null
) {
  const [usingFallback, setUsingFallback] = useState(false)
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    setUsingFallback(false)
    setFailed(false)
    setLoaded(false)
  }, [src])

  const effectiveSlug = explicitSlug || getSlug()
  const primary = resolveMediaUrl(src)
  const cached = getCachedLocalMedia(effectiveSlug, field)

  let displaySrc = ''
  if (!failed) {
    if (usingFallback) {
      displaySrc = cached
    } else if (primary) {
      displaySrc = primary
    } else if (cached) {
      displaySrc = cached
    }
  }

  const isDataUrl = displaySrc.startsWith('data:')

  const onLoad = useCallback(() => {
    setLoaded(true)
  }, [])

  const onError = useCallback(() => {
    if (!usingFallback && cached && cached !== primary) {
      setUsingFallback(true)
      setLoaded(false)
      return
    }
    setFailed(true)
    setLoaded(true)
  }, [usingFallback, cached, primary])

  const imgRef = useCallback((el: HTMLImageElement | null) => {
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true)
    }
  }, [])

  return {
    displaySrc,
    hasImage: Boolean(displaySrc),
    loaded: loaded || isDataUrl,
    onLoad,
    onError,
    imgRef,
  }
}
