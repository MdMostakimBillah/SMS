import { authApi, ApiError } from './api'

/**
 * Runtime super-admin login path management.
 *
 * The active login secret is stored in localStorage so it can be rotated
 * instantly without a rebuild. Falls back to the build-time `VITE_LOGIN_PATH`
 * env var, then to `/super-admin/login`.
 *
 * SECURITY: This is an obscurity/UI-entry layer only — never an
 * authentication or authorization control. The API always authenticates at
 * `/api/auth/login`, independently of this route.
 */

const STORAGE_KEY = 'edutech_login_secret'
export const DEFAULT_LOGIN_SECRET = 'edutech-core-admin'

/**
 * Returns the active login secret path (normalized: trimmed, without leading or trailing slashes).
 * Checks localStorage first, then VITE_LOGIN_PATH env, then DEFAULT_LOGIN_SECRET.
 * Never returns empty string so route evaluation is always strict and fail-closed.
 */
export function getLoginSecret(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      const cleanStored = stored.trim().replace(/^\/+|\/+$/g, '')
      if (cleanStored) return cleanStored
    }
  } catch { /* ignore */ }
  const envVal = import.meta.env.VITE_LOGIN_PATH || ''
  const cleanEnv = envVal.trim().replace(/^\/+|\/+$/g, '')
  return cleanEnv || DEFAULT_LOGIN_SECRET
}

/**
 * Validates whether an incoming path token matches the active super admin login secret.
 * Enforces strict non-empty matching (fail-closed).
 */
export function isValidLoginSecret(candidate?: string): boolean {
  if (!candidate) return false
  const active = getLoginSecret()
  const cleanCandidate = candidate.trim().replace(/^\/+|\/+$/g, '')
  const envVal = (import.meta.env.VITE_LOGIN_PATH || '').trim().replace(/^\/+|\/+$/g, '')
  if (active && cleanCandidate && active === cleanCandidate) return true
  if (envVal && cleanCandidate && envVal === cleanCandidate) return true
  return false
}

export type LoginPathVerifyStatus = 'valid' | 'invalid' | 'transient_error'

function isTransientVerifyError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.status === 429 || err.status === 500 || err.status === 502 || err.status === 503 || err.status === 504
  }
  return err instanceof Error && err.name === 'AbortError'
}

/**
 * Verifies an incoming login path candidate remotely while distinguishing
 * explicit invalidity (`valid === false`) from transient server cold-start /
 * gateway failures (`502/503/504/429/AbortError`), retrying once before failing.
 */
export async function verifyLoginSecretStatus(candidate?: string): Promise<LoginPathVerifyStatus> {
  if (!candidate) return 'invalid'
  const cleanCandidate = candidate.trim().replace(/^\/+|\/+$/g, '')
  if (!cleanCandidate) return 'invalid'

  if (isValidLoginSecret(cleanCandidate)) {
    return 'valid'
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await authApi.verifyLoginPath(cleanCandidate)
      if (res?.valid) {
        setLoginSecret(cleanCandidate)
        return 'valid'
      }
      return 'invalid'
    } catch (err) {
      if (isTransientVerifyError(err)) {
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 600))
          continue
        }
        return 'transient_error'
      }
      return 'invalid'
    }
  }
  return 'invalid'
}

/**
 * Asynchronously verifies whether an incoming candidate path matches the active login path.
 * Checks local fast-path first. If not matched, checks backend database via `/api/auth/verify-login-path`.
 * If verified remotely, persists to localStorage so subsequent local checks succeed immediately.
 */
export async function verifyLoginSecretRemote(candidate?: string): Promise<boolean> {
  const status = await verifyLoginSecretStatus(candidate)
  return status === 'valid'
}

/**
 * Persist a new login secret path to localStorage. Returns the path set.
 */
export function setLoginSecret(path: string): string {
  const clean = path.trim().replace(/^\/+|\/+$/g, '')
  try {
    localStorage.setItem(STORAGE_KEY, clean)
  } catch { /* ignore */ }
  return clean
}

const SECRET_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

/**
 * Generate a cryptographically unpredictable URL-safe login path segment using
 * Web Crypto CSPRNG (`crypto.getRandomValues`) with rejection sampling to avoid modulo bias.
 */
export function generateSecureLoginSecret(length = 20): string {
  const safeLength = Math.max(8, Math.min(64, Math.floor(length)))
  const webCrypto = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined
  if (!webCrypto || typeof webCrypto.getRandomValues !== 'function') {
    throw new Error('Secure cryptographic random generator is unavailable in this environment')
  }

  const alphabetLen = SECRET_ALPHABET.length
  const maxValidByte = Math.floor(256 / alphabetLen) * alphabetLen
  let out = ''
  const buf = new Uint8Array(safeLength * 2)

  while (out.length < safeLength) {
    webCrypto.getRandomValues(buf)
    for (let i = 0; i < buf.length && out.length < safeLength; i++) {
      if (buf[i] < maxValidByte) {
        out += SECRET_ALPHABET[buf[i] % alphabetLen]
      }
    }
  }
  return out
}

/**
 * Generate a new cryptographically random login secret, persist it, and return it.
 * Calling this instantly invalidates the previous login URL.
 */
export function rotateLoginSecret(): string {
  return setLoginSecret(generateSecureLoginSecret(20))
}

/**
 * Remove the persisted login secret, falling back to the env var or default.
 */
export function clearLoginSecret(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch { /* ignore */ }
}

/**
 * Returns the full login route: `/${secret}/login` when a secret is active,
 * otherwise `/super-admin/login`.
 */
export function getLoginRoute(): string {
  const secret = getLoginSecret()
  return secret ? `/${secret}/login` : '/super-admin/login'
}

/**
 * Returns the direct secret path: `/${secret}` when a secret is active,
 * otherwise `/super-admin/login`.
 */
export function getSecretPath(): string {
  const secret = getLoginSecret()
  return secret ? `/${secret}` : '/super-admin/login'
}
