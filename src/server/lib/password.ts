import { timingSafeEqual } from 'node:crypto'
import { argon2id as nobleArgon2id, argon2i as nobleArgon2i, argon2d as nobleArgon2d } from '@noble/hashes/argon2'
import { isCloudflareWorkerRuntime } from './dbContext'

const PBKDF2_PREFIX = '$pbkdf2-sha256$'
const PBKDF2_ITERATIONS = 100_000
const PBKDF2_KEY_BITS = 256

function randomBytesWeb(bytes = 16): Uint8Array {
  const buf = new Uint8Array(bytes)
  globalThis.crypto.getRandomValues(buf)
  return buf
}

function toBase64NoPad(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64').replace(/=+$/g, '')
}

async function derivePbkdf2(password: string, salt: Uint8Array, iterations: number, dkBytes: number): Promise<Uint8Array> {
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  )
  const bits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: new Uint8Array(salt),
      iterations,
    },
    keyMaterial,
    dkBytes * 8
  )
  return new Uint8Array(bits)
}

/**
 * Hash a plaintext password using native Web Crypto PBKDF2-SHA256.
 * Works natively in Cloudflare Workers (zero WebAssembly.compile), Node.js, and browsers.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytesWeb(16)
  const derived = await derivePbkdf2(password, salt, PBKDF2_ITERATIONS, PBKDF2_KEY_BITS / 8)
  return `${PBKDF2_PREFIX}i=${PBKDF2_ITERATIONS}$${toBase64NoPad(salt)}$${toBase64NoPad(derived)}`
}

async function verifyPbkdf2(storedHash: string, password: string): Promise<boolean> {
  const parts = storedHash.split('$')
  // ["", "pbkdf2-sha256", "i=100000", "<salt>", "<hash>"]
  if (parts.length !== 5 || parts[1] !== 'pbkdf2-sha256') return false
  const iterMatch = /^i=(\d+)$/.exec(parts[2])
  if (!iterMatch) return false
  const iterations = Number(iterMatch[1])
  if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 2_000_000) return false

  const salt = Buffer.from(parts[3], 'base64')
  const expected = Buffer.from(parts[4], 'base64')
  if (salt.length === 0 || expected.length === 0) return false

  const actual = await derivePbkdf2(password, salt, iterations, expected.length)
  if (actual.length !== expected.length) return false
  return timingSafeEqual(actual, expected)
}

/**
 * Pure-JS Argon2 verification fallback (zero WebAssembly.compile) for legacy
 * `$argon2id$` / `$argon2i$` / `$argon2d$` hashes inside Cloudflare Workers.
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

/**
 * Verify a password against either `$pbkdf2-sha256$` or legacy `$argon2*$` PHC hashes.
 */
export async function verifyPassword(storedHash: string, password: string): Promise<boolean> {
  if (!storedHash) return false
  try {
    if (storedHash.startsWith(PBKDF2_PREFIX)) {
      return await verifyPbkdf2(storedHash, password)
    }
    if (storedHash.startsWith('$argon2')) {
      if (!isCloudflareWorkerRuntime()) {
        try {
          const { argon2Verify } = await import('hash-wasm')
          return await argon2Verify({ password, hash: storedHash })
        } catch {
          // Fall back to pure-JS @noble/hashes when WebAssembly.compile is disallowed
        }
      }
      return verifyArgon2PureJs(storedHash, password)
    }
    return false
  } catch {
    return false
  }
}
