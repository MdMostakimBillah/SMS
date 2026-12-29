import fs from 'node:fs'
import path from 'node:path'
import dotenv from 'dotenv'
import type { Express } from 'express'
import { PrismaClient } from '@prisma/client'
import { createApp } from './app.js'
import { createStorageFromEnv } from './storage.js'
import { ensureDatabaseSchema } from './lib/ensure-schema.js'
import { DbKeepAlive } from './lib/db-keepalive.js'
import { authPool } from './lib/better-auth.js'
import { syncAllAccountsToNeonAuth } from './lib/neonAuthSync.js'
import { ensureSuperAdmin, ensureSuperAdminPlatformSchool } from './lib/ensureSuperAdmin.js'
import { readEnvLoginPath } from './lib/envLoginPathSync.js'

interface ApiRuntimeState {
  appPromise?: Promise<Express>
  bootstrapPromise?: Promise<void>
  prisma?: PrismaClient
  dbKeepAlive?: DbKeepAlive
  envLoaded?: boolean
}

const globalForApi = globalThis as unknown as { __edutechApiRuntime?: ApiRuntimeState }
const runtimeState: ApiRuntimeState = (globalForApi.__edutechApiRuntime ??= {})

function hydrateEnvFiles() {
  if (runtimeState.envLoaded) return
  runtimeState.envLoaded = true

  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), 'apps/api/.env'),
  ]
  for (const envFile of candidates) {
    if (fs.existsSync(envFile)) {
      dotenv.config({ path: envFile, override: false })
    }
  }
}

function buildCorsOrigin(): string {
  const port = process.env.PORT || '3000'
  const origins = new Set<string>([
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ])
  if (process.env.CF_PAGES_URL) {
    origins.add(process.env.CF_PAGES_URL.trim())
  }
  if (process.env.PUBLIC_FRONTEND_URL) {
    origins.add(process.env.PUBLIC_FRONTEND_URL.trim())
  }
  if (process.env.BASE_DOMAIN) {
    origins.add(`https://${process.env.BASE_DOMAIN.trim().replace(/^https?:\/\//i, '')}`)
  }
  if (process.env.VERCEL_URL) {
    origins.add(`https://${process.env.VERCEL_URL.trim()}`)
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    origins.add(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`)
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
    if (!process.env.VERCEL) {
      await prisma.session
        .deleteMany({ where: { expiresAt: { lt: new Date() } } })
        .catch((err: unknown) =>
          console.error('[API] startup session cleanup failed:', err instanceof Error ? err.message : err)
        )
    }
  } catch (err) {
    console.warn('[API] Background bootstrap warning:', err instanceof Error ? err.message : err)
  }
}

async function initApiApp(): Promise<Express> {
  hydrateEnvFiles()

  if (process.env.VERCEL && !process.env.DISABLE_ENV_FILE_SYNC) {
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

  const prisma = (runtimeState.prisma ??= new PrismaClient())

  // Run schema/super-admin bootstrap without blocking initial /health or request handling
  if (!runtimeState.bootstrapPromise) {
    runtimeState.bootstrapPromise = runBootstrap(prisma)
  }

  const dbKeepAlive = (runtimeState.dbKeepAlive ??= new DbKeepAlive({ prisma, pool: authPool }))
  if (!process.env.VERCEL) {
    dbKeepAlive.start()
  }

  const storage = createStorageFromEnv()
  if (!storage) {
    console.warn('[API] R2 media storage NOT configured — /api/media endpoints will answer 503')
  }

  return createApp({
    prisma,
    jwtSecret,
    corsOrigin,
    storage,
    licenseSecret,
    dbKeepAlive,
    enableCompression: false,
  })
}

export function getApiApp(): Promise<Express> {
  if (!runtimeState.appPromise) {
    runtimeState.appPromise = initApiApp().catch((err) => {
      runtimeState.appPromise = undefined
      throw err
    })
  }
  return runtimeState.appPromise
}

export function getRuntimePrisma(): PrismaClient | undefined {
  return runtimeState.prisma
}
