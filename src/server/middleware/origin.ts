import type { AppRequest, AppResponse, NextFunction } from '../webRouter'

function normalizeOrigin(value: string): string | null {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (url.username || url.password) return null
  return `${url.protocol}//${url.host}`.toLowerCase()
}

export const LAN_OR_LOCAL_ORIGIN_RE =
  /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)(?::\d+)?$/i

export function requireTrustedOrigin(corsOrigin: string) {
  const trusted = new Set(
    corsOrigin
      .split(',')
      .map((entry) => normalizeOrigin(entry.trim()))
      .filter((entry): entry is string => entry !== null)
  )

  return (req: AppRequest, res: AppResponse, next: NextFunction) => {
    const origin = req.headers.origin
    if (!origin || typeof origin !== 'string') {
      return next()
    }

    const normalized = normalizeOrigin(origin)
    if (!normalized) {
      return res.status(403).json({ error: 'Invalid request origin' })
    }
    if (trusted.has(normalized) || LAN_OR_LOCAL_ORIGIN_RE.test(normalized)) {
      return next()
    }

    const host = req.headers.host?.toLowerCase()
    const originHost = normalized.slice(normalized.indexOf('://') + 3)
    if (host && originHost === host) {
      return next()
    }

    return res.status(403).json({ error: 'Invalid request origin' })
  }
}
