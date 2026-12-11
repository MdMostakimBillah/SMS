/**
 * Live Neon Better Auth & SMTP Verification Script
 *
 * Usage:
 *   npm run verify:auth --prefix apps/api              # Read-only health & parity check
 *   npm run verify:auth --prefix apps/api -- --sync    # Also sync any missing public users/schools into neon_auth
 */
import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { auth, authPool } from '../src/lib/better-auth.js'
import { ensureDatabaseSchema } from '../src/lib/ensure-schema.js'
import { syncAllAccountsToNeonAuth } from '../src/lib/neonAuthSync.js'
import { getSmtpStatus, verifySmtpConnection } from '../src/lib/mailer.js'

const shouldSync = process.argv.includes('--sync')
const prisma = new PrismaClient()

async function main() {
  console.log('=== Live Neon Better Auth & SMTP Verification ===\n')

  // 1. Check Neon DB connection
  const t0 = performance.now()
  await prisma.$queryRawUnsafe('SELECT 1')
  const latencyMs = Math.round(performance.now() - t0)
  console.log(`[1/4] Neon PostgreSQL connected (${latencyMs}ms)`)

  if (shouldSync) {
    await ensureDatabaseSchema(prisma)
    await syncAllAccountsToNeonAuth(prisma, authPool)
    console.log('[sync] Reconciled public tables -> neon_auth schema.')
  }

  // 2. Check neon_auth tables & sync parity
  const tables = ['user', 'account', 'session', 'verification', 'organization', 'member'] as const
  const tableStatus: Record<string, number | string> = {}
  for (const tbl of tables) {
    try {
      const res = await authPool.query(`SELECT count(*)::int AS c FROM neon_auth."${tbl}"`)
      tableStatus[tbl] = res.rows[0]?.c ?? 0
    } catch (err) {
      tableStatus[tbl] = `ERROR: ${err instanceof Error ? err.message : String(err)}`
    }
  }
  console.log('[2/4] neon_auth table counts:', tableStatus)

  const missingUsers = await prisma.$queryRawUnsafe<Array<{ id: string; role: string }>>(
    `SELECT u.id, u.role
     FROM users u
     LEFT JOIN neon_auth.user nu ON nu.id = u.id::uuid
     LEFT JOIN neon_auth.account na ON na."userId" = u.id::uuid AND na."providerId" = 'credential'
     WHERE nu.id IS NULL OR na.id IS NULL`
  )
  const missingSchools = await prisma.$queryRawUnsafe<Array<{ id: string; domain: string | null }>>(
    `SELECT s.id, s.domain
     FROM schools s
     LEFT JOIN neon_auth.organization no ON no.id = s.id::uuid
     WHERE no.id IS NULL`
  )
  console.log('[2/4] Sync parity:', {
    unsyncedUsers: missingUsers.length,
    unsyncedSchools: missingSchools.length,
  })
  if (missingUsers.length > 0 || missingSchools.length > 0) {
    console.log('      Tip: pass --sync to synchronize missing records into neon_auth.')
  }

  // 3. Verify Better Auth context & secret
  const ctx = await auth.$context
  console.log('[3/4] Better Auth initialized:', {
    baseURL: ctx.baseURL,
    sessionCookieName: ctx.authCookies.sessionToken.name,
    hasCustomSecret: Boolean(process.env.BETTER_AUTH_SECRET || process.env.JWT_SECRET),
    superAdminEmailConfigured: Boolean(process.env.SUPER_ADMIN_EMAIL?.trim()),
    staticPinFallbackSet: Boolean(process.env.SUPER_ADMIN_SECURITY_PIN?.trim()),
  })

  // 4. Verify SMTP configuration
  const smtp = getSmtpStatus()
  console.log('[4/4] SMTP config:', smtp)
  if (smtp.configured) {
    const smtpCheck = await verifySmtpConnection()
    console.log('[4/4] SMTP handshake:', smtpCheck.ok ? 'OK (ready to send OTPs)' : `FAILED (${smtpCheck.error})`)
  } else {
    console.log('[4/4] SMTP handshake: SKIPPED (set SMTP_USER and SMTP_PASS in apps/api/.env)')
  }
}

main()
  .catch((err) => {
    console.error('[verify-neon-auth] Failed:', err instanceof Error ? err.message : err)
    process.exit(1)
  })
  .finally(async () => {
    await authPool.end().catch(() => {})
    await prisma.$disconnect()
  })
