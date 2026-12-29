import type { PrismaClient } from '@prisma/client'

const SCHEMA_VERSION_KEY = 'db_schema_version'
const SCHEMA_VERSION_VALUE = '2026-12-26-perf-v1'

/**
 * Ensures all required database columns and tables exist in PostgreSQL.
 *
 * Runs idempotently on server startup using `ADD COLUMN IF NOT EXISTS`.
 * Skips redundant DDL on warm/concurrent serverless cold starts once
 * `SCHEMA_VERSION_VALUE` is recorded in `system_config`.
 */
export async function ensureDatabaseSchema(prisma: PrismaClient): Promise<void> {
  try {
    const existingVersion = await prisma.systemConfig?.findUnique?.({
      where: { key: SCHEMA_VERSION_KEY },
      select: { value: true },
    })
    if (existingVersion?.value === SCHEMA_VERSION_VALUE) {
      return
    }
  } catch {
    // Table may not exist yet on first boot — proceed with full schema check
  }
  // 1. Ensure all columns on schools table exist
  try {
    await prisma.$executeRawUnsafe(`
      DO $$
      BEGIN
        -- School domain fields
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "online_data" TEXT DEFAULT '[]';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "syllabus_data" TEXT DEFAULT '{}';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "assignments_data" TEXT DEFAULT '{}';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "attendance_data" TEXT DEFAULT '{}';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "devices_data" TEXT DEFAULT '{}';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "library_data" TEXT DEFAULT '{}';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "notifications_data" TEXT DEFAULT '[]';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "bookmarks_data" TEXT DEFAULT '{}';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "exams_data" TEXT DEFAULT '{}';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "hr_data" TEXT DEFAULT '{}';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "expenses_data" TEXT DEFAULT '{}';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "others_income_data" TEXT DEFAULT '{}';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "hostel_data" TEXT DEFAULT '{}';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "transport_data" TEXT DEFAULT '{}';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "store_data" TEXT DEFAULT '{}';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "fees_data" TEXT DEFAULT '{}';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "classes_data" TEXT DEFAULT '[]';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "routines_data" TEXT DEFAULT '[]';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "banner" TEXT;
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "banner_position" TEXT DEFAULT '{"x":0,"y":0}';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "brand_name" TEXT;
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "brand_color" TEXT DEFAULT '#6366f1';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "motto" TEXT;
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "motto_bn" TEXT;
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "eiin" TEXT;
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "website" TEXT;
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "address_bn" TEXT;
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "sessions" TEXT DEFAULT '["2025-26"]';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "breaks" TEXT DEFAULT '[]';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "storage_mode" TEXT DEFAULT 'cloud';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "server_url" TEXT DEFAULT '';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "folder_name" TEXT DEFAULT '';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "status" TEXT DEFAULT 'active';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "plan" TEXT DEFAULT 'basic';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "expires_at" TIMESTAMP(3);
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "max_students" INTEGER DEFAULT 500;
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "max_teachers" INTEGER DEFAULT 50;
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "payment_status" TEXT DEFAULT 'paid';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "billing_cycle" TEXT DEFAULT 'monthly';
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "sms_allocated" INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "sms_used" INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "sms_balance" INTEGER NOT NULL DEFAULT 0;

        -- Per-account cross-device UI theme preferences
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "theme" TEXT;
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "theme_updated_at" DOUBLE PRECISION NOT NULL DEFAULT 0;

        -- Proof that the account owner controls the mailbox (set only after an
        -- OTP is verified). Mirrored to neon_auth.user."emailVerified".
        ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_verified_at" TIMESTAMP;
      END $$;
    `)
    console.log('[schema] Schools table columns verified.')
  } catch (err) {
    console.warn('[schema] Warning: Could not verify schools table columns:', err instanceof Error ? err.message : err)
  }

  // 2. System configuration key-value storage (for dynamic login path, etc.)
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "system_config" (
        "key" TEXT PRIMARY KEY,
        "value" TEXT NOT NULL,
        "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `)
    console.log('[schema] System config table verified.')
  } catch (err) {
    console.warn('[schema] Warning: Could not verify system_config table:', err instanceof Error ? err.message : err)
  }

  // 2.5. Multi-tenant SMS purchases, quota allocations, and dispatch logs
  try {
    const smsStatements = [
      `CREATE TABLE IF NOT EXISTS "sms_purchases" (
        "id" TEXT PRIMARY KEY,
        "provider" TEXT NOT NULL,
        "quantity" INTEGER NOT NULL,
        "unit_price" DOUBLE PRECISION NOT NULL,
        "total_cost" DOUBLE PRECISION NOT NULL,
        "ref_id" TEXT NOT NULL,
        "notes" TEXT,
        "purchased_by" TEXT,
        "purchased_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );`,
      `CREATE TABLE IF NOT EXISTS "sms_allocations" (
        "id" TEXT PRIMARY KEY,
        "school_id" TEXT NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        "school_name" TEXT NOT NULL,
        "amount" INTEGER NOT NULL,
        "type" TEXT NOT NULL DEFAULT 'credit',
        "note" TEXT,
        "allocated_by" TEXT,
        "allocated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );`,
      `CREATE TABLE IF NOT EXISTS "sms_dispatch_logs" (
        "id" TEXT PRIMARY KEY,
        "school_id" TEXT REFERENCES "schools"("id") ON DELETE SET NULL ON UPDATE CASCADE,
        "school_name" TEXT NOT NULL,
        "phone" TEXT NOT NULL,
        "message" TEXT NOT NULL,
        "trigger_type" TEXT NOT NULL DEFAULT 'manual',
        "provider" TEXT NOT NULL,
        "provider_message_id" TEXT,
        "segments" INTEGER NOT NULL DEFAULT 1,
        "status" TEXT NOT NULL DEFAULT 'sent',
        "provider_response" TEXT,
        "error" TEXT,
        "sent_by" TEXT,
        "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );`,
    ]
    for (const sql of smsStatements) {
      await prisma.$executeRawUnsafe(sql)
    }
    console.log('[schema] SMS distribution tables verified.')
  } catch (err) {
    console.warn('[schema] Warning: Could not verify SMS distribution tables:', err instanceof Error ? err.message : err)
  }

  // 2.6. Storage switch requests table (Cloud <-> Local PC approvals & migration tracking)
  try {
    const storageRequestStatements = [
      `CREATE TABLE IF NOT EXISTS "storage_switch_requests" (
        "id" TEXT PRIMARY KEY,
        "school_id" TEXT NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        "school_name" TEXT NOT NULL,
        "school_slug" TEXT NOT NULL,
        "eiin" TEXT,
        "from_mode" TEXT NOT NULL,
        "to_mode" TEXT NOT NULL,
        "status" TEXT NOT NULL DEFAULT 'pending',
        "reason" TEXT,
        "requested_by_id" TEXT,
        "requested_by_name" TEXT,
        "requested_by_email" TEXT,
        "local_summary" TEXT,
        "cloud_summary" TEXT,
        "staged_snapshot" TEXT,
        "staged_snapshot_key" TEXT,
        "cleanup_summary" TEXT,
        "reviewed_by" TEXT,
        "review_note" TEXT,
        "reviewed_at" TIMESTAMP(3),
        "transfer_verified_at" TIMESTAMP(3),
        "cloud_cleaned_at" TIMESTAMP(3),
        "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );`,
      `CREATE INDEX IF NOT EXISTS "storage_switch_requests_school_id_status_idx" ON "storage_switch_requests"("school_id", "status");`,
      `CREATE INDEX IF NOT EXISTS "storage_switch_requests_status_created_at_idx" ON "storage_switch_requests"("status", "created_at");`,
    ]
    for (const sql of storageRequestStatements) {
      await prisma.$executeRawUnsafe(sql)
    }
    console.log('[schema] Storage switch requests table verified.')
  } catch (err) {
    console.warn('[schema] Warning: Could not verify storage_switch_requests table:', err instanceof Error ? err.message : err)
  }

  // 2.7. High-concurrency normalized tables & indexes for exam marks, exam attendance, and fee payments
  try {
    const scaleStatements = [
      `CREATE TABLE IF NOT EXISTS "exam_marks" (
        "id" TEXT PRIMARY KEY,
        "school_id" TEXT NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        "exam_id" TEXT NOT NULL,
        "student_id" TEXT NOT NULL,
        "subject_id" TEXT NOT NULL,
        "class_id" TEXT NOT NULL,
        "section_id" TEXT NOT NULL,
        "sub_exam_marks" TEXT NOT NULL DEFAULT '{}',
        "total_marks" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "grade" TEXT NOT NULL DEFAULT 'F',
        "entered_at" TEXT NOT NULL DEFAULT '',
        "updated_at" TEXT NOT NULL DEFAULT '',
        "server_updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "exam_marks_school_id_exam_id_student_id_subject_id_key" ON "exam_marks"("school_id", "exam_id", "student_id", "subject_id");`,
      `CREATE INDEX IF NOT EXISTS "exam_marks_school_id_exam_id_class_id_section_id_idx" ON "exam_marks"("school_id", "exam_id", "class_id", "section_id");`,
      `CREATE INDEX IF NOT EXISTS "exam_marks_school_id_server_updated_at_idx" ON "exam_marks"("school_id", "server_updated_at");`,
      `CREATE TABLE IF NOT EXISTS "exam_attendances" (
        "id" TEXT PRIMARY KEY,
        "school_id" TEXT NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        "exam_id" TEXT NOT NULL,
        "student_id" TEXT NOT NULL,
        "class_id" TEXT NOT NULL,
        "section_id" TEXT NOT NULL,
        "date" TEXT NOT NULL,
        "shift" TEXT NOT NULL,
        "status" TEXT NOT NULL DEFAULT 'present',
        "scanned_by" TEXT NOT NULL DEFAULT '',
        "scanned_at" TEXT NOT NULL DEFAULT '',
        "server_updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "exam_attendances_school_id_exam_id_student_id_date_shift_key" ON "exam_attendances"("school_id", "exam_id", "student_id", "date", "shift");`,
      `CREATE INDEX IF NOT EXISTS "exam_attendances_school_id_exam_id_date_idx" ON "exam_attendances"("school_id", "exam_id", "date");`,
      `CREATE TABLE IF NOT EXISTS "fee_payments" (
        "id" TEXT PRIMARY KEY,
        "school_id" TEXT NOT NULL REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        "student_id" TEXT NOT NULL,
        "fee_structure_id" TEXT NOT NULL DEFAULT '',
        "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "discount" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "paid_at" TEXT NOT NULL,
        "method" TEXT NOT NULL DEFAULT 'cash',
        "reference" TEXT NOT NULL DEFAULT '',
        "note" TEXT NOT NULL DEFAULT '',
        "collected_by" TEXT NOT NULL DEFAULT '',
        "batch_id" TEXT,
        "for_month" TEXT,
        "receipt_no" TEXT,
        "created_at" TEXT NOT NULL DEFAULT '',
        "server_created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );`,
      `CREATE INDEX IF NOT EXISTS "fee_payments_school_id_paid_at_idx" ON "fee_payments"("school_id", "paid_at");`,
      `CREATE INDEX IF NOT EXISTS "fee_payments_school_id_student_id_idx" ON "fee_payments"("school_id", "student_id");`,
      `CREATE INDEX IF NOT EXISTS "fee_payments_school_id_batch_id_idx" ON "fee_payments"("school_id", "batch_id");`,
      `CREATE INDEX IF NOT EXISTS "fee_payments_school_id_receipt_no_idx" ON "fee_payments"("school_id", "receipt_no");`,
      `CREATE TABLE IF NOT EXISTS "school_counters" (
        "school_id" TEXT PRIMARY KEY REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        "fee_receipt_seq" INTEGER NOT NULL DEFAULT 0,
        "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );`,
      `CREATE INDEX IF NOT EXISTS "schools_status_idx" ON "schools"("status");`,
      `CREATE INDEX IF NOT EXISTS "students_school_id_status_active_idx" ON "students"("school_id", "status", "active");`,
      `CREATE INDEX IF NOT EXISTS "sessions_expires_at_idx" ON "sessions"("expires_at");`,
    ]
    for (const sql of scaleStatements) {
      await prisma.$executeRawUnsafe(sql)
    }
    console.log('[schema] High-concurrency exam/fee tables & indexes verified.')
  } catch (err) {
    console.warn('[schema] Warning: Could not verify scale tables:', err instanceof Error ? err.message : err)
  }

  // 3. Better Auth schema & tables for Google OAuth & social authentication
  try {
    await prisma.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS neon_auth;`).catch(() => {})

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS neon_auth.user (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        "emailVerified" BOOLEAN NOT NULL DEFAULT false,
        image TEXT,
        role TEXT,
        banned BOOLEAN DEFAULT false,
        "banReason" TEXT,
        "banExpires" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `).catch(() => {})

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS neon_auth.session (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "expiresAt" TIMESTAMP NOT NULL,
        token TEXT NOT NULL UNIQUE,
        "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW(),
        "ipAddress" TEXT,
        "userAgent" TEXT,
        "userId" UUID NOT NULL REFERENCES neon_auth.user(id) ON DELETE CASCADE,
        "activeOrganizationId" UUID
      );
    `).catch(() => {})

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS neon_auth.account (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "accountId" TEXT NOT NULL,
        "providerId" TEXT NOT NULL,
        "userId" UUID NOT NULL REFERENCES neon_auth.user(id) ON DELETE CASCADE,
        "accessToken" TEXT,
        "refreshToken" TEXT,
        "idToken" TEXT,
        "accessTokenExpiresAt" TIMESTAMP,
        "refreshTokenExpiresAt" TIMESTAMP,
        scope TEXT,
        password TEXT,
        "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `).catch(() => {})

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS neon_auth.verification (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        identifier TEXT NOT NULL,
        value TEXT NOT NULL,
        "expiresAt" TIMESTAMP NOT NULL,
        "createdAt" TIMESTAMP DEFAULT NOW(),
        "updatedAt" TIMESTAMP DEFAULT NOW()
      );
    `).catch(() => {})

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS neon_auth.organization (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        logo TEXT,
        metadata TEXT,
        "createdAt" TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `).catch(() => {})

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS neon_auth.member (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "organizationId" UUID NOT NULL REFERENCES neon_auth.organization(id) ON DELETE CASCADE,
        "userId" UUID NOT NULL REFERENCES neon_auth.user(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `).catch(() => {})

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS neon_auth.invitation (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "organizationId" UUID NOT NULL REFERENCES neon_auth.organization(id) ON DELETE CASCADE,
        email TEXT NOT NULL,
        role TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        "expiresAt" TIMESTAMP NOT NULL,
        "inviterId" UUID NOT NULL REFERENCES neon_auth.user(id) ON DELETE CASCADE,
        "createdAt" TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `).catch(() => {})

    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "neon_auth_account_user_provider_idx" ON neon_auth.account("userId", "providerId");`).catch(() => {})
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "neon_auth_member_org_user_idx" ON neon_auth.member("organizationId", "userId");`).catch(() => {})
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "neon_auth_verification_identifier_idx" ON neon_auth.verification(identifier);`).catch(() => {})
    await prisma.systemConfig?.upsert?.({
      where: { key: SCHEMA_VERSION_KEY },
      create: { key: SCHEMA_VERSION_KEY, value: SCHEMA_VERSION_VALUE },
      update: { value: SCHEMA_VERSION_VALUE },
    }).catch(() => {})
    console.log('[schema] Database schema verified successfully.')
  } catch (err) {
    console.warn('[schema] Warning: Neon auth schema setup skipped:', err instanceof Error ? err.message : err)
  }
}
