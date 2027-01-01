import { timingSafeEqual } from 'node:crypto'
import { argon2id as nobleArgon2id, argon2i as nobleArgon2i, argon2d as nobleArgon2d } from '@noble/hashes/argon2'

/**
 * Pure-JS Argon2 verification fallback (zero WebAssembly.compile) for legacy
 * `$argon2id$` / `$argon2i$` / `$argon2d$` hashes inside Cloudflare Workers.
 * Kept in a separate module so normal PBKDF2 / OTP / API routes never pay the
 * cold-start parse cost of `@noble/hashes/argon2`.
 */
export function verifyArgon2PureJs(storedHash: string, password: string): boolean {
  const parts = storedHash.split('$')
  // ["", "argon2id", "v=19", "m=65536,t=3,p=1", "<salt>", "<hash>"]
  if (parts.length < 5) return false
  const variant = parts[1]
  const hasVersion = parts[2]?.startsWith('v=')
  const paramStr = hasVersion ? parts[3] : parts[2]
  const saltStr = hasVersion ? parts[4] : parts[3]
  const hashStr = hasVersion ? parts[5] : parts[4]
  if (!paramStr || !saltStr || !hashStr) return false

  const version = hasVersion ? Number(parts[2].slice(2)) : 19
  const params: Record<string, number> = {}
  for (const kv of paramStr.split(',')) {
    const [k, v] = kv.split('=')
    if (k && v) params[k] = Number(v)
  }
  const m = params.m
  const t = params.t
  const p = params.p
  if (!m || !t || !p) return false

  const salt = Buffer.from(saltStr, 'base64')
  const expected = Buffer.from(hashStr, 'base64')
  if (salt.length === 0 || expected.length === 0) return false

  const opts = { m, t, p, dkLen: expected.length, version }
  const fn =
    variant === 'argon2id'
      ? nobleArgon2id
      : variant === 'argon2i'
        ? nobleArgon2i
        : variant === 'argon2d'
          ? nobleArgon2d
          : null
  if (!fn) return false

  const actual = fn(password, salt, opts)
  if (actual.length !== expected.length) return false
  return timingSafeEqual(actual, expected)
}
