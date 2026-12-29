import { argon2id, argon2Verify } from 'hash-wasm'

export const ARGON2_HASH_OPTIONS = {
  memoryCost: 64 * 1024, // 64 MiB (matches previous @node-rs/argon2 config)
  timeCost: 3,
  parallelism: 1,
  hashLength: 32,
} as const

function randomSalt(bytes = 16): Uint8Array {
  const buf = new Uint8Array(bytes)
  globalThis.crypto.getRandomValues(buf)
  return buf
}

/**
 * Hash a plaintext password using pure-WASM Argon2id (compatible with Node, Next.js,
 * and Cloudflare Workers without native `.node` addons) producing standard PHC format.
 */
export async function hashPassword(password: string): Promise<string> {
  return argon2id({
    password,
    salt: randomSalt(16),
    parallelism: ARGON2_HASH_OPTIONS.parallelism,
    iterations: ARGON2_HASH_OPTIONS.timeCost,
    memorySize: ARGON2_HASH_OPTIONS.memoryCost,
    hashLength: ARGON2_HASH_OPTIONS.hashLength,
    outputType: 'encoded',
  })
}

/**
 * Verify a password against an Argon2 ($argon2id$ / $argon2i$ / $argon2d$) PHC hash.
 */
export async function verifyPassword(storedHash: string, password: string): Promise<boolean> {
  if (!storedHash || !storedHash.startsWith('$argon2')) return false
  try {
    return await argon2Verify({ password, hash: storedHash })
  } catch {
    return false
  }
}
