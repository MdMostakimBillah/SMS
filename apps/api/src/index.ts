import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { hash } from '@node-rs/argon2'
import { createApp } from './app.js'
import { createStorageFromEnv } from './storage.js'
import { ensureDatabaseSchema } from './lib/ensure-schema.js'
import { DbKeepAlive } from './lib/db-keepalive.js'
import { authPool } from './lib/better-auth.js'
import { syncAllAccountsToNeonAuth, syncSchoolToNeonAuth, syncUserToNeonAuth } from './lib/neonAuthSync.js'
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

async function ensureSuperAdmin(prisma: PrismaClient) {
  const email = (process.env.SUPER_ADMIN_EMAIL || 'admin@edutech.local').toLowerCase()
  const password = process.env.SUPER_ADMIN_PASSWORD?.trim()
  try {
    const existing = await prisma.user.findFirst({ where: { role: 'super_admin' } })
    if (!existing) {
      // Fail closed: never bootstrap a super admin with a known/default
      // password. If no account exists yet, an explicit strong password MUST
      // be provided via the environment.
      if (!password || password.length < 12) {
        console.error(
          '[FATAL] No super admin exists and SUPER_ADMIN_PASSWORD is not set to a strong value (min 12 chars). ' +
            'Refusing to create an account with a default password. Set SUPER_ADMIN_PASSWORD and restart.'
        )
        process.exit(1)
      }
      console.log(`[bootstrap] Creating default encrypted super admin account`)
      const passwordHash = await hash(password, {
        algorithm: 2, // Argon2id
        memoryCost: 64 * 1024,
        timeCost: 3,
        parallelism: 1,
      })
      const created = await prisma.user.create({
        data: {
          email,
          passwordHash,
          role: 'super_admin',
          name: 'Super Administrator',
          isActive: true,
        },
      })
      await syncUserToNeonAuth(created)
      console.log(`[bootstrap] Super admin created successfully with Argon2id encryption and synced to neon_auth.`)
    } else {
      await syncUserToNeonAuth(existing)
    }
  } catch (err) {
    console.error('[bootstrap] Failed to verify super admin account:', err instanceof Error ? err.message : err)
  }
}

async function ensureSuperAdminPlatformSchool(prisma: PrismaClient) {
  try {
    const existing = await prisma.school.findFirst({
      where: { OR: [{ domain: 'edutech' }, { domain: 'main' }] },
    })
    if (!existing) {
      const createdPlatform = await prisma.school.create({
        data: {
          name: 'EduTech Platform',
          nameBn: 'এডুটেক প্ল্যাটফর্ম',
          domain: 'edutech',
          brandName: 'EduTech',
          brandColor: '#6366f1',
          status: 'active',
          plan: 'enterprise',
          paymentStatus: 'paid',
          billingCycle: 'lifetime',
          motto: 'Empowering Education with Intelligent Management',
          mottoBn: 'স্মার্ট ও আধুনিক শিক্ষাব্যবস্থাপনা',
        },
      })
      await syncSchoolToNeonAuth(createdPlatform)
      console.log(`[bootstrap] Default EduTech Platform account verified/created.`)
    } else {
      await syncSchoolToNeonAuth(existing)
    }
  } catch (err) {
    console.error('[bootstrap] Failed to verify EduTech platform school:', err instanceof Error ? err.message : err)
  }
}

const prisma = new PrismaClient()
await ensureDatabaseSchema(prisma)
await ensureSuperAdminPlatformSchool(prisma)
await ensureSuperAdmin(prisma)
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

// Keep-alive self-ping: prevents free hosting tiers (e.g. Render) from sleeping after 15 mins
// and touches the database via /health/db to verify connectivity.
const externalUrl = process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_API_URL || ''
if (externalUrl && (process.env.NODE_ENV === 'production' || process.env.RENDER || Boolean(process.env.RENDER_EXTERNAL_URL))) {
  const KEEP_ALIVE_INTERVAL = 14 * 60 * 1000 // every 14 minutes (just before 15 min idle sleep)
  const keepAlive = setInterval(async () => {
    try {
      const res = await fetch(`${externalUrl}/health/db`)
      console.log(`[keep-alive] Render & DB self-ping: ${res.status}`)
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
