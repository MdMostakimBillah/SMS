import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { createApp } from './app'
import { handleAppRequest, type AppRouter } from './webRouter'
import { createStorageFromEnv } from './storage'
import { ensureDatabaseSchema } from './lib/ensure-schema'
import { DbKeepAlive } from './lib/db-keepalive'
import { getAuthPool } from './lib/better-auth'
import { syncAllAccountsToNeonAuth } from './lib/neonAuthSync'
import { ensureSuperAdmin, ensureSuperAdminPlatformSchool } from './lib/ensureSuperAdmin'
import { readEnvLoginPath } from './lib/envLoginPathSync'

interface ApiRuntimeState {
  routerPromise?: Promise<AppRouter>
  bootstrapPromise?: Promise<void>
  prisma?: PrismaClient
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

async function runBootstrap(prisma: PrismaClient): Promise<void> {
  try {
    await ensureDatabaseSchema(prisma)
    await ensureSuperAdminPlatformSchool(prisma)
    await ensureSuperAdmin(prisma, { exitOnMissingPassword: false })
    void syncAllAccountsToNeonAuth(prisma)
  } catch (err) {
    console.warn('[API] Background bootstrap warning:', err instanceof Error ? err.message : err)
  }
}

function createPrismaClient(databaseUrl: string): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
  })
  return new PrismaClient({ adapter })
}

async function initApiRouter(): Promise<AppRouter> {
  if (!process.env.DISABLE_ENV_FILE_SYNC) {
    process.env.DISABLE_ENV_FILE_SYNC = 'true'
  }

  if (!process.env.VITE_LOGIN_PATH && !process.env.SUPER_ADMIN_LOGIN_PATH) {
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

  const prisma = (runtimeState.prisma ??= createPrismaClient(databaseUrl))

  if (!runtimeState.bootstrapPromise) {
    runtimeState.bootstrapPromise = runBootstrap(prisma)
  }

  const dbKeepAlive = (runtimeState.dbKeepAlive ??= new DbKeepAlive({ prisma, pool: getAuthPool() }))
  const storage = createStorageFromEnv()

  return createApp({
    prisma,
    jwtSecret,
    corsOrigin,
    storage,
    licenseSecret,
    dbKeepAlive,
  })
}

export function getApiRouter(): Promise<AppRouter> {
  if (!runtimeState.routerPromise) {
    runtimeState.routerPromise = initApiRouter().catch((err) => {
      runtimeState.routerPromise = undefined
      throw err
    })
  }
  return runtimeState.routerPromise
}

export async function handleApiRequest(request: Request): Promise<Response> {
  const router = await getApiRouter()
  return handleAppRequest(request, router)
}

export function getRuntimePrisma(): PrismaClient | undefined {
  return runtimeState.prisma
}
