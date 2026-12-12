#!/usr/bin/env bash
# Creates (if needed) and syncs the isolated test database.
# Never touches the development database.
set -euo pipefail
cd "$(dirname "$0")/.."

set -a
source .env
set +a

TEST_URL="${TEST_DATABASE_URL:-postgresql://edutech:${DB_PASSWORD:-changeme}@localhost:5432/edutech_test}"
DB_NAME="edutech_test"

echo "[test-db] Ensuring database ${DB_NAME} exists..."
docker exec edutech-postgres-1 psql -U edutech -d postgres -tc \
  "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1 ||
  docker exec edutech-postgres-1 psql -U edutech -d postgres -c "CREATE DATABASE ${DB_NAME}"

echo "[test-db] Pushing schema to ${DB_NAME}..."
DIRECT_URL="$TEST_URL" DATABASE_URL="$TEST_URL" npx prisma db push --skip-generate --accept-data-loss

# prisma db push only manages the public schema; the Better Auth tables
# (neon_auth.*) are created by ensureDatabaseSchema at server startup, so a
# brand-new test database needs them created explicitly or OTP tests fail.
echo "[test-db] Ensuring neon_auth schema..."
DIRECT_URL="$TEST_URL" DATABASE_URL="$TEST_URL" npx tsx scripts/init-test-neon-auth.ts

echo "[test-db] Ready."
