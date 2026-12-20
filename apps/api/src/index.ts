import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { createApp } from './app.js'
import { createStorageFromEnv } from './storage.js'
import { ensureDatabaseSchema } from './lib/ensure-schema.js'
import { DbKeepAlive } from './lib/db-keepalive.js'
import { authPool } from './lib/better-auth.js'
import { syncAllAccountsToNeonAuth } from './lib/neonAuthSync.js'
import { ensureSuperAdmin, ensureSuperAdminPlatformSchool } from './lib/ensureSuperAdmin.js'
import { readEnvLoginPath } from './lib/envLoginPathSync.js'

// Hydrate only VITE_LOGIN_PATH from project root .env when api cwd/.env omits it,
// without importing or shadowing other environment variables.
if (!process.env.VITE_LOGIN_PATH && !process.env.SUPER_ADMIN_LOGIN_PATH) {
  const rootEnvPath = await readEnvLoginPath()
  if (rootEnvPath) {
    process.env.VITE_LOGIN_PATH = `/${rootEnvPath}`
  }
}

const PORT = process.env.PORT || 3001

function requireEnv(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) {
    console.error(`[FATAL] ${name} environment variable is required`)
    process.exit(1)
  }
  return value
}

requireEnv('DATABASE_URL')
const JWT_SECRET = requireEnv('JWT_SECRET')
const CORS_ORIGIN = requireEnv('CORS_ORIGIN')
if (JWT_SECRET.length < 32) {
  console.error('[FATAL] JWT_SECRET must be at least 32 characters')
  process.exit(1)
}
// License signing secret; empty string disables licensing enforcement.
const LICENSE_SECRET = process.env.LICENSE_SECRET || process.env.VITE_LICENSE_SECRET || ''

const prisma = new PrismaClient()
await ensureDatabaseSchema(prisma)
await ensureSuperAdminPlatformSchool(prisma)
await ensureSuperAdmin(prisma, { exitOnMissingPassword: true })
void syncAllAccountsToNeonAuth(prisma)

// Neon Database Heartbeat Keep-Alive:
// Prevents Neon serverless compute from auto-suspending after 5 minutes of inactivity.
// Debounces pings when real user traffic is active, executes lightweight SELECT 1 every 3.5 minutes.
const dbKeepAlive = new DbKeepAlive({ prisma, pool: authPool })
dbKeepAlive.start()

const storage = createStorageFromEnv()
if (!storage) {
  console.warn('[API] R2 media storage NOT configured — /api/media endpoints will answer 503')
}
const app = createApp({ prisma, jwtSecret: JWT_SECRET, corsOrigin: CORS_ORIGIN, storage, licenseSecret: LICENSE_SECRET, dbKeepAlive })

const server = app.listen(PORT, () => {
  console.log(`[API] Server running on http://localhost:${PORT}`)
})

// Hourly cleanup of expired sessions
const sessionCleanup = setInterval(() => {
  prisma.session
    .deleteMany({ where: { expiresAt: { lt: new Date() } } })
    .catch((err: unknown) => console.error('[API] session cleanup failed:', err instanceof Error ? err.message : err))
}, 60 * 60 * 1000)
sessionCleanup.unref()

// Keep-alive self-ping: keeps free web hosting (e.g. Render) warm without querying Neon every 14 mins
// (hitting /health instead of /health/db lets Neon auto-suspend when idle so Free tier compute hours are preserved).
const externalUrl = process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_API_URL || ''
if (externalUrl && (process.env.NODE_ENV === 'production' || process.env.RENDER || Boolean(process.env.RENDER_EXTERNAL_URL))) {
  const KEEP_ALIVE_INTERVAL = 14 * 60 * 1000 // every 14 minutes (just before 15 min idle sleep)
  const keepAlive = setInterval(async () => {
    try {
      const res = await fetch(`${externalUrl}/health`)
      console.log(`[keep-alive] Render self-ping: ${res.status}`)
    } catch (err) {
      console.warn('[keep-alive] Ping failed:', err instanceof Error ? err.message : err)
    }
  }, KEEP_ALIVE_INTERVAL)
  keepAlive.unref()
}

let shuttingDown = false
async function shutdown(signal: string) {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`[API] Received ${signal}, shutting down gracefully`)
  dbKeepAlive.stop()
  const force = setTimeout(() => {
    console.error('[API] Forced shutdown after timeout')
    process.exit(1)
  }, 10000)
  force.unref()
  clearInterval(sessionCleanup)
  server.close(async () => {
    try {
      await prisma.$disconnect()
    } finally {
      clearTimeout(force)
      process.exit(0)
    }
  })
}

process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT', () => void shutdown('SIGINT'))

export { prisma, JWT_SECRET }
