/** Creates the neon_auth schema/tables in the isolated test database. */
import 'dotenv/config'
// prepare-test-db.sh passes DATABASE_URL pointing at edutech_test; only trust
// it when it really is the test DB, never the dev URL from .env.
const envUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || ''
const testUrl = envUrl.includes('edutech_test')
  ? envUrl
  : `postgresql://edutech:${process.env.DB_PASSWORD || 'changeme'}@localhost:5432/edutech_test`
process.env.DATABASE_URL = testUrl
process.env.DIRECT_URL = testUrl
const { PrismaClient } = await import('@prisma/client')
const { ensureDatabaseSchema } = await import('../src/lib/ensure-schema.js')
const prisma = new PrismaClient()
await ensureDatabaseSchema(prisma)
await prisma.$disconnect()
console.log('[test-db] neon_auth schema ready.')
