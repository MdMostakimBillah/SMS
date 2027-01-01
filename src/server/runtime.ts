import type { PrismaClient } from '@prisma/client'
import { createApp } from './app'
import { handleAppRequest, type AppRouter } from './webRouter'
import { createStorageFromEnv } from './storage'
import { DbKeepAlive } from './lib/db-keepalive'
import {
  authPoolProxy,
  createPoolForUrl,
  createPrismaForUrl,
  createRequestDbScope,
  getCloudflareExecutionContext,
  isCloudflareWorkerRuntime,
  prismaProxy,
  runWithRequestDb,
} from './lib/dbContext'

interface ApiRuntimeState {
  router?: AppRouter
  bootstrapStarted?: boolean
  bootstrapDone?: boolean
  dbKeepAlive?: DbKeepAlive
}

const globalForApi = globalThis as unknown as { __edutechNextRuntime?: ApiRuntimeState }
const runtimeState: ApiRuntimeState = (globalForApi.__edutechNextRuntime ??= {})

function buildCorsOrigin(): string {
  const port = process.env.PORT || '3000'
  const origins = new Set<string>([
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:8787',
    'http://127.0.0.1:8787',
  ])
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    origins.add(process.env.NEXT_PUBLIC_SITE_URL.trim())
  }
  if (process.env.CF_PAGES_URL) {
    const cf = process.env.CF_PAGES_URL.trim()
    origins.add(cf.startsWith('http') ? cf : `https://${cf}`)
  }
  if (process.env.CORS_ORIGIN) {
    for (const entry of process.env.CORS_ORIGIN.split(',')) {
      const trimmed = entry.trim()
      if (trimmed) origins.add(trimmed)
    }
  }
  return Array.from(origins).join(',')
}

async function runIsolatedBootstrap(databaseUrl: string): Promise<void> {
  const bootstrapScope = createRequestDbScope(databaseUrl)
  try {
    await runWithRequestDb(bootstrapScope, async () => {
      const [
        { ensureDatabaseSchema },
        { ensureSuperAdmin, ensureSuperAdminPlatformSchool },
        { syncAllAccountsToNeonAuth },
      ] = await Promise.all([
        import('./lib/ensure-schema'),
        import('./lib/ensureSuperAdmin'),
        import('./lib/neonAuthSync'),
      ])
      const prisma = bootstrapScope.getPrisma()
      await ensureDatabaseSchema(prisma)
      await ensureSuperAdminPlatformSchool(prisma)
      await ensureSuperAdmin(prisma, { exitOnMissingPassword: false })
      await syncAllAccountsToNeonAuth(prisma)
    })
    runtimeState.bootstrapDone = true
  } catch (err) {
    runtimeState.bootstrapStarted = false
    console.warn('[API] Background bootstrap warning:', err instanceof Error ? err.message : err)
  } finally {
    await bootstrapScope.dispose()
  }
}

async function initApiRouter(): Promise<AppRouter> {
  if (!process.env.DISABLE_ENV_FILE_SYNC) {
    process.env.DISABLE_ENV_FILE_SYNC = 'true'
  }

  if (!process.env.VITE_LOGIN_PATH && !process.env.SUPER_ADMIN_LOGIN_PATH && !isCloudflareWorkerRuntime()) {
    const { readEnvLoginPath } = await import('./lib/envLoginPathSync')
    const rootEnvPath = await readEnvLoginPath().catch(() => null)
    if (rootEnvPath) {
      process.env.VITE_LOGIN_PATH = `/${rootEnvPath}`
    }
  }

  const databaseUrl = process.env.DATABASE_URL?.trim()
  if (!databaseUrl) {
    throw new Error('[API] DATABASE_URL environment variable is required')
  }

  const jwtSecret = process.env.JWT_SECRET?.trim()
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error('[API] JWT_SECRET environment variable (min 32 chars) is required')
  }

  const corsOrigin = buildCorsOrigin()
  const licenseSecret = process.env.LICENSE_SECRET || process.env.VITE_LICENSE_SECRET || ''
  const dbKeepAlive = (runtimeState.dbKeepAlive ??= new DbKeepAlive({ prisma: prismaProxy, pool: authPoolProxy }))
  const storage = createStorageFromEnv()

  return createApp({
    prisma: prismaProxy,
    jwtSecret,
    corsOrigin,
    storage,
    licenseSecret,
    dbKeepAlive,
  })
}

export async function getApiRouter(): Promise<AppRouter> {
  if (!runtimeState.router) {
    runtimeState.router = await initApiRouter()
  }
  return runtimeState.router
}

export async function handleApiRequest(request: Request): Promise<Response> {
  const router = await getApiRouter()
  const databaseUrl = (process.env.DATABASE_URL || '').trim()
  const scope = createRequestDbScope(databaseUrl)

  const pathname = new URL(request.url).pathname
  const isHealthCheck = pathname === '/health' || pathname.startsWith('/health/')
  const shouldRunStartupBootstrap =
    !isCloudflareWorkerRuntime() || process.env.WORKER_STARTUP_BOOTSTRAP === 'true'
  if (shouldRunStartupBootstrap && !runtimeState.bootstrapStarted && !isHealthCheck && databaseUrl) {
    runtimeState.bootstrapStarted = true
    const cfCtx = getCloudflareExecutionContext()
    const bootstrapPromise = runIsolatedBootstrap(databaseUrl)
    if (cfCtx?.waitUntil) {
      cfCtx.waitUntil(bootstrapPromise)
    } else {
      void bootstrapPromise
    }
  }

  try {
    return await runWithRequestDb(scope, () => handleAppRequest(request, router))
  } finally {
    const cfCtx = getCloudflareExecutionContext()
    if (isCloudflareWorkerRuntime() && cfCtx?.waitUntil) {
      cfCtx.waitUntil(scope.dispose())
    } else {
      await scope.dispose()
    }
  }
}

export function getRuntimePrisma(): PrismaClient | undefined {
  return prismaProxy
}

export { createPoolForUrl, createPrismaForUrl }
