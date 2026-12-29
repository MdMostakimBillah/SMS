-- CreateTable
CREATE TABLE IF NOT EXISTS "storage_switch_requests" (
    "id" TEXT NOT NULL,
    "school_id" TEXT NOT NULL,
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
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "storage_switch_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "storage_switch_requests_school_id_status_idx"
    ON "storage_switch_requests"("school_id", "status");

CREATE INDEX IF NOT EXISTS "storage_switch_requests_status_created_at_idx"
    ON "storage_switch_requests"("status", "created_at");

-- AddForeignKey (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'storage_switch_requests_school_id_fkey') THEN
    ALTER TABLE "storage_switch_requests" ADD CONSTRAINT "storage_switch_requests_school_id_fkey"
      FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
