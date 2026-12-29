import { getEnvBaseDomain } from './env'

function normalizeHost(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
    .toLowerCase()
}

/**
 * Resolves the active base domain without hardcoding a hosting vendor.
 *
 * Priority:
 * 1. Explicit `NEXT_PUBLIC_BASE_DOMAIN` / `VITE_BASE_DOMAIN` (used for custom-domain wildcard subdomains)
 * 2. Current browser `window.location.hostname` (works on any `*.pages.dev`, custom domain, or localhost)
 * 3. Non-browser fallback (`edutech.pages.dev`)
 */
export function getBaseDomain(): string {
  const configured = normalizeHost(getEnvBaseDomain())
  if (configured) return configured

  if (typeof window !== 'undefined' && window.location?.hostname) {
    return window.location.hostname.toLowerCase()
  }

  return 'edutech.pages.dev'
}

/** Formats a path-based institution URL (`<domain>/i/<slug>`). */
export function getInstitutionPathUrl(slug: string): string {
  const cleanSlug = slug.trim().replace(/^\/+/, '')
  const base = getBaseDomain()
  return cleanSlug ? `${base}/i/${cleanSlug}` : base
}
