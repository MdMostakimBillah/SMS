-- Persistent "email verified" flag for the app's own users table.
-- neon_auth.verification rows are short-lived (10-15 min), so verification
-- proof had nowhere to live: Better Auth's neon_auth.user."emailVerified" was
-- simply hardcoded to true for every synced account.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_verified_at" TIMESTAMP;

-- Backfill existing accounts as verified: they were already mirrored into
-- neon_auth with emailVerified = true, so this preserves current behaviour.
-- Accounts created after this migration only get a value when an OTP was
-- actually verified for them.
UPDATE "users"
SET "email_verified_at" = COALESCE("updated_at", "created_at")
WHERE "email_verified_at" IS NULL;
