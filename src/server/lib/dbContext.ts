import { AsyncLocalStorage } from 'node:async_hooks'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaNeon } from '@prisma/adapter-neon'
import { Pool as NeonPool, neonConfig } from '@neondatabase/serverless'
import pg from 'pg'

const { Pool: PgPool } = pg

export type DatabasePool = pg.Pool | NeonPool

export interface RequestDbScope {
  databaseUrl: string
  getPrisma: () => PrismaClient
  getAuthPool: () => DatabasePool
  dispose: () => Promise<void>
}

const requestDbStorage = new AsyncLocalStorage<RequestDbScope>()

const globalForDb = globalThis as unknown as {
  __edutechFallbackPrisma?: PrismaClient
  __edutechFallbackPrismaUrl?: string
  __edutechFallbackAuthPool?: DatabasePool
  __edutechFallbackAuthPoolUrl?: string
}

export function isNeonDatabaseUrl(databaseUrl: string): boolean {
  if (!databaseUrl) return false
  if (process.env.USE_NEON_DRIVER === 'true') return true
  if (process.env.USE_NEON_DRIVER === 'false') return false
  try {
    const parsed = new URL(databaseUrl)
    const host = parsed.hostname.toLowerCase()
    return host.endsWith('.neon.tech') || host.includes('.neon.')
  } catch {
    return databaseUrl.toLowerCase().includes('neon.tech')
  }
}

export function isCloudflareWorkerRuntime(): boolean {
  const cfSym = Symbol.for('__cloudflare-context__')
  if ((globalThis as Record<symbol, unknown>)[cfSym] !== undefined) {
    return true
  }
  return typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers'
}

function configureNeonStatelessFetch(): void {
  // Use Neon's stateless HTTPS fetch endpoint for all Pool.query() calls so no
  // idle TCP/WebSocket connections ever cross Cloudflare Worker request boundaries.
  neonConfig.poolQueryViaFetch = true
}

export function createPoolForUrl(databaseUrl: string, maxConnections = 5): DatabasePool {
  if (isNeonDatabaseUrl(databaseUrl)) {
    configureNeonStatelessFetch()
    const pool = new NeonPool({
      connectionString: databaseUrl,
      max: maxConnections,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 15_000,
    })
    pool.on('error', (err: unknown) => {
      console.warn('[auth-pool] Idle connection error:', err instanceof Error ? err.message : err)
    })
    return pool
  }

  const pool = new PgPool({
    connectionString: databaseUrl,
    max: maxConnections,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 15_000,
  })
  pool.on('error', (err) => {
    console.warn('[auth-pool] Idle connection error:', err instanceof Error ? err.message : err)
  })
  return pool
}

export function createPrismaForUrl(databaseUrl: string, maxConnections = 5): PrismaClient {
  if (isNeonDatabaseUrl(databaseUrl)) {
    configureNeonStatelessFetch()
    const adapter = new PrismaNeon({
      connectionString: databaseUrl,
      max: maxConnections,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 15_000,
    })
    return new PrismaClient({ adapter })
  }

  const adapter = new PrismaPg({
    connectionString: databaseUrl,
    max: maxConnections,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 15_000,
  })
  return new PrismaClient({ adapter })
}

function getOrCreateSingletonPrisma(databaseUrl: string, maxConnections = 10): PrismaClient {
  if (!globalForDb.__edutechFallbackPrisma || globalForDb.__edutechFallbackPrismaUrl !== databaseUrl) {
    if (globalForDb.__edutechFallbackPrisma) {
      void globalForDb.__edutechFallbackPrisma.$disconnect().catch(() => {})
    }
    globalForDb.__edutechFallbackPrisma = createPrismaForUrl(databaseUrl, maxConnections)
    globalForDb.__edutechFallbackPrismaUrl = databaseUrl
  }
  return globalForDb.__edutechFallbackPrisma
}

function getOrCreateSingletonAuthPool(databaseUrl: string, maxConnections = 10): DatabasePool {
  if (!globalForDb.__edutechFallbackAuthPool || globalForDb.__edutechFallbackAuthPoolUrl !== databaseUrl) {
    if (globalForDb.__edutechFallbackAuthPool) {
      void globalForDb.__edutechFallbackAuthPool.end().catch(() => {})
    }
    globalForDb.__edutechFallbackAuthPool = createPoolForUrl(databaseUrl, maxConnections)
    globalForDb.__edutechFallbackAuthPoolUrl = databaseUrl
  }
  return globalForDb.__edutechFallbackAuthPool
}

/**
 * Creates a request-isolated DB scope for TCP/pg environments, or reuses the
 * stateless HTTPS singleton when connected via Neon's fetch endpoint (`poolQueryViaFetch`),
 * avoiding costly per-request Prisma WASM client re-instantiation on Cloudflare Workers.
 */
export function createRequestDbScope(databaseUrl: string): RequestDbScope {
  if (isNeonDatabaseUrl(databaseUrl)) {
    configureNeonStatelessFetch()
    return {
      databaseUrl,
      getPrisma() {
        return getOrCreateSingletonPrisma(databaseUrl, 10)
      },
      getAuthPool() {
        return getOrCreateSingletonAuthPool(databaseUrl, 10)
      },
      async dispose() {
        // Neon HTTP fetch queries are stateless; keeping the isolate client cached saves CPU.
      },
    }
  }

  let prismaInstance: PrismaClient | null = null
  let authPoolInstance: DatabasePool | null = null

  return {
    databaseUrl,
    getPrisma() {
      if (!prismaInstance) {
        prismaInstance = createPrismaForUrl(databaseUrl, 3)
      }
      return prismaInstance
    },
    getAuthPool() {
      if (!authPoolInstance) {
        authPoolInstance = createPoolForUrl(databaseUrl, 3)
      }
      return authPoolInstance
    },
    async dispose() {
      const tasks: Array<Promise<unknown>> = []
      if (prismaInstance) {
        const p = prismaInstance
        prismaInstance = null
        tasks.push(p.$disconnect().catch(() => {}))
      }
      if (authPoolInstance) {
        const pool = authPoolInstance
        authPoolInstance = null
        tasks.push(pool.end().catch(() => {}))
      }
      if (tasks.length > 0) {
        await Promise.allSettled(tasks)
      }
    },
  }
}

export function runWithRequestDb<T>(scope: RequestDbScope, fn: () => Promise<T>): Promise<T> {
  return requestDbStorage.run(scope, fn)
}

export function getActivePrisma(): PrismaClient {
  const scope = requestDbStorage.getStore()
  if (scope) {
    return scope.getPrisma()
  }
  const url = (process.env.DATABASE_URL || '').trim()
  return getOrCreateSingletonPrisma(url, 10)
}

export function getActiveAuthPool(): pg.Pool {
  const scope = requestDbStorage.getStore()
  if (scope) {
    return scope.getAuthPool() as unknown as pg.Pool
  }
  const url = (process.env.DATABASE_URL || '').trim()
  return getOrCreateSingletonAuthPool(url, 10) as unknown as pg.Pool
}

export function getCloudflareExecutionContext(): { waitUntil?: (promise: Promise<unknown>) => void } | undefined {
  const cfSym = Symbol.for('__cloudflare-context__')
  const cfContext = (globalThis as Record<symbol, { ctx?: { waitUntil?: (p: Promise<unknown>) => void } } | undefined>)[
    cfSym
  ]
  return cfContext?.ctx
}

export function scheduleBackgroundTask(promise: Promise<unknown>): void {
  const safe = promise.catch(() => {})
  const cfCtx = getCloudflareExecutionContext()
  if (cfCtx?.waitUntil) {
    cfCtx.waitUntil(safe)
  } else {
    void safe
  }
}

export const prismaProxy: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getActivePrisma()
    const value = Reflect.get(client, prop, client)
    return typeof value === 'function' ? value.bind(client) : value
  },
})

export const authPoolProxy: pg.Pool = new Proxy({} as pg.Pool, {
  get(_target, prop) {
    const pool = getActiveAuthPool()
    const value = Reflect.get(pool, prop, pool)
    return typeof value === 'function' ? value.bind(pool) : value
  },
})
