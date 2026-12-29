/**
 * Unified environment reader compatible with both Next.js (`process.env.NEXT_PUBLIC_*`)
 * and Vitest/Vite (`import.meta.env.VITE_*`).
 *
 * Next.js statically replaces `process.env.NEXT_PUBLIC_*` literals at build time,
 * so each public variable must be referenced by its exact literal property name.
 */

function viteEnv(): Record<string, unknown> | undefined {
  try {
    return (import.meta as unknown as { env?: Record<string, unknown> })?.env
  } catch {
    return undefined
  }
}

export function getEnvApiUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL || String(viteEnv()?.VITE_API_URL || '')
}

export function getEnvBaseDomain(): string {
  return process.env.NEXT_PUBLIC_BASE_DOMAIN || String(viteEnv()?.VITE_BASE_DOMAIN || '')
}

export function getEnvLoginPath(): string {
  return process.env.NEXT_PUBLIC_LOGIN_PATH || String(viteEnv()?.VITE_LOGIN_PATH || '')
}

export function getEnvSuperAdminEmail(): string {
  return process.env.NEXT_PUBLIC_SUPER_ADMIN_EMAIL || String(viteEnv()?.VITE_SUPER_ADMIN_EMAIL || '')
}

export function getEnvLicenseSecret(): string {
  return process.env.NEXT_PUBLIC_LICENSE_SECRET || String(viteEnv()?.VITE_LICENSE_SECRET || '')
}

export function getEnvLicenseHeartbeatUrl(): string {
  return process.env.NEXT_PUBLIC_LICENSE_HEARTBEAT_URL || String(viteEnv()?.VITE_LICENSE_HEARTBEAT_URL || '')
}

export function getEnvSentryDsn(): string {
  return process.env.NEXT_PUBLIC_SENTRY_DSN || String(viteEnv()?.VITE_SENTRY_DSN || '')
}

export function getEnvBaseUrl(): string {
  const v = viteEnv()
  return (typeof v?.BASE_URL === 'string' && v.BASE_URL) ? v.BASE_URL : '/'
}

export function isDevMode(): boolean {
  const v = viteEnv()
  if (typeof v?.DEV === 'boolean') return v.DEV
  return process.env.NODE_ENV === 'development'
}

export function getEnvMode(): string {
  const v = viteEnv()
  if (typeof v?.MODE === 'string' && v.MODE) return v.MODE
  return process.env.NODE_ENV || 'production'
}

export function getAppVersion(): string {
  if (typeof __APP_VERSION__ === 'string' && __APP_VERSION__) return __APP_VERSION__
  return process.env.NEXT_PUBLIC_APP_VERSION || ''
}
